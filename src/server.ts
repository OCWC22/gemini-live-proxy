/**
 * Gemini Live WebSocket Proxy
 *
 * Purpose: Bridges React Native iOS WebSocket connections to Gemini Live API.
 * Why: RN WebSockets have issues with Gemini's binary/blob handling. Node.js works.
 *
 * Architecture:
 *   Client (RN iOS) → Railway Proxy → Gemini Live API
 *
 * Environment Variables:
 *   PORT: Server port (default: 8080)
 *   MAIN_API_URL: Your Vercel API for token issuance
 */

import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";

const app = express();
const PORT = process.env.PORT || 8080;
const server = app.listen(PORT);
const MAIN_API_URL = process.env.MAIN_API_URL || "https://app.agi.tech";

const wss = new WebSocketServer({ server });

// Gemini WebSocket endpoint for BidiGenerateContent
const GEMINI_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService/BidiGenerateContentConstrained";

interface TokenResponse {
  token: string;
  expiry: string;
}

/**
 * Request ephemeral token from main API
 * Token endpoint handles Gemini API authentication
 */
async function issueToken(
  userId: string,
  mode: "stt" | "s2s"
): Promise<TokenResponse> {
  const url = `${MAIN_API_URL}/api/gemini/live-token`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-User-Id": userId,
    },
    body: JSON.stringify({ mode }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`Token issuance failed: ${res.status} ${text}`);
  }

  return res.json() as Promise<TokenResponse>;
}

/**
 * Extract userId from WebSocket upgrade request
 */
function getUserIdFromRequest(req: IncomingMessage): string | null {
  const url = new URL(req.url || "", "http://localhost");
  return url.searchParams.get("userId");
}

/**
 * Extract mode from WebSocket upgrade request
 */
function getModeFromRequest(req: IncomingMessage): "stt" | "s2s" {
  const url = new URL(req.url || "", "http://localhost");
  const mode = url.searchParams.get("mode");
  return mode === "s2s" ? "s2s" : "stt";
}

/**
 * Main WebSocket connection handler
 */
wss.on("connection", async (clientWs: WebSocket, req: IncomingMessage) => {
  const userId = getUserIdFromRequest(req);
  const mode = getModeFromRequest(req);

  console.log(`[${new Date().toISOString()}] Connection attempt - userId: ${userId}, mode: ${mode}`);

  if (!userId) {
    console.log(`[${new Date().toISOString()}] Rejected: Missing userId`);
    clientWs.close(4001, "Missing userId parameter");
    return;
  }

  let upstreamWs: WebSocket | null = null;

  try {
    // Step 1: Get ephemeral token from our API
    const tokenData = await issueToken(userId, mode);
    console.log(`[${new Date().toISOString()}] Token issued for ${userId}`);

    // Step 2: Connect to Gemini Live API
    const geminiWsUrl = `${GEMINI_WS_BASE}?alt=protoJSON&access_token=${tokenData.token}`;
    upstreamWs = new WebSocket(geminiWsUrl, {
      handshakeTimeout: 30000,
    });

    // Step 3: Set up bidirectional forwarding

    // Client → Gemini
    clientWs.on("message", (data: Buffer) => {
      if (upstreamWs?.readyState === WebSocket.OPEN) {
        upstreamWs.send(data);
      }
    });

    // Gemini → Client
    upstreamWs.on("message", (data: Buffer) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(data);
      }
    });

    // Handle upstream connection open
    upstreamWs.on("open", () => {
      console.log(`[${new Date().toISOString()}] Upstream connected for ${userId}`);
    });

    // Handle upstream errors
    upstreamWs.on("error", (err) => {
      console.error(`[${new Date().toISOString()}] Upstream error for ${userId}:`, err);
      clientWs.close(1011, "Upstream connection error");
    });

    // Handle client errors
    clientWs.on("error", (err) => {
      console.error(`[${new Date().toISOString()}] Client error for ${userId}:`, err);
      upstreamWs?.close();
    });

    // Cleanup on close
    const closeHandler = () => {
      console.log(`[${new Date().toISOString()}] Connection closed for ${userId}`);
      upstreamWs?.close();
      clientWs.close();
    };

    clientWs.on("close", closeHandler);
    upstreamWs.on("close", closeHandler);

  } catch (err) {
    console.error(`[${new Date().toISOString()}] Connection failed for ${userId}:`, err);
    clientWs.close(1011, `Proxy error: ${err instanceof Error ? err.message : "Unknown"}`);
  }
});

// Health check endpoint for Railway
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "healthy", timestamp: new Date().toISOString() });
});

console.log(`Gemini Live Proxy running on port ${PORT}`);
console.log(`Main API URL: ${MAIN_API_URL}`);
