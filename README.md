# Gemini Live WebSocket Proxy

**Purpose**: Fixes React Native iOS WebSocket issues with Gemini Live API by proxying through Node.js.

## Architecture

```
Expo RN (iOS)
    ↓ WebSocket
Railway Proxy (Node.js)
    ↓ WebSocket
Gemini 2.5 Flash Live API
```

## Why This Exists

React Native WebSocket implementation has issues with Gemini Live's binary/blob handling. Node.js WebSockets work reliably.

## Local Development

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Run in development mode
npm run dev

# Or run production build
npm start
```

## Railway Deployment

### 1. Push to GitHub

```bash
cd gemini-live-proxy
git init
git add .
git commit -m "Initial: Gemini Live WebSocket proxy"
git remote add origin git@github.com:your-org/gemini-live-proxy.git
git push -u origin main
```

### 2. Create Railway Project

1. Go to [railway.app](https://railway.app)
2. Click **New Project**
3. Select **Deploy from GitHub**
4. Choose your repository

### 3. Configure Environment Variables

In Railway project settings, add:

| Variable | Value |
|----------|-------|
| `PORT` | `8080` (default) |
| `MAIN_API_URL` | `https://app.agi.tech` (your Vercel API) |

### 4. Deploy

Railway will auto-deploy on push. Get your WebSocket URL from the Railway dashboard.

## Client Usage

Connect from React Native:

```typescript
const ws = new WebSocket(
  `wss://your-proxy.up.railway.app?mode=s2s&userId=${USER_ID}`
);
```

Parameters:
- `mode`: `"stt"` (speech-to-text) or `"s2s"` (speech-to-speech)
- `userId`: Required user identifier

## Health Check

```bash
curl https://your-proxy.up.railway.app/health
```

Returns:
```json
{"status":"healthy","timestamp":"2025-12-23T..."}
```

## How It Works

1. Client connects to proxy with `userId` and `mode`
2. Proxy calls `/api/gemini/live-token` on your main API for ephemeral token
3. Proxy opens WebSocket to Gemini Live with token
4. Bidirectional forwarding: client ↔ proxy ↔ Gemini
5. Cleanup on connection close

## Monitoring

Logs include:
- Connection attempts with userId/mode
- Token issuance
- Upstream connection status
- Errors and close reasons

View logs in Railway dashboard.

## License

MIT
