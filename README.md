# `@softtynet/fca-js` (v4.0.0)

Enterprise-grade Facebook Messenger Protocol SDK written in **TypeScript**, compiled to **pure CommonJS**, engineered for **24/7 multi-account isolation**, **Zero-Port outbound networking**, **Zero Disk I/O**, and **Bytenode V8 Bytecode compatibility**.

## Architecture Highlights (v4.0)

- **Strict Per-Instance Isolation**: Every `FcaClient` owns its own `CookieVault` (`tough-cookie`), `HttpClient` (`axios` + `HttpsProxyAgent` with `proxy: false`), `BrowserProfile`, `MqttTransport`, `TimerRegistry`, and `DedupeCache`. Run 100+ accounts in a single Node.js process with zero cross-contamination.
- **100% Static Top-Level Imports**: Zero `fs.readdirSync` + dynamic `require()`, zero dynamic `import()`. Safe for Electron `app.asar`, bundlers, and `bytenode` `.jsc` compilation.
- **Zero-Port & Zero Disk I/O**: Outbound-only connections to `*.facebook.com` and `*.messenger.com`. Cookies live in RAM and emit `session:update` events for host-side AES-256 storage.
- **Consistent Browser Fingerprint**: `BrowserProfile` keeps `User-Agent`, `Sec-CH-UA`, and `Sec-CH-UA-Platform` 100% synchronized across HTTP and WebSocket/MQTT.
- **Fail-Fast Checkpoint & Session Protection**: `errorClassifier` detects Facebook checkpoints (`1357004`, `/checkpoint/`), expired sessions (`1357001`, `190`, `/login`), and temporary blocks (`368`), immediately halting auto-reconnect and emitting `auth:invalid`.
- **Non-Blocking Realtime MQTT**: Powered by `mqtt` v5 + `ws` (`WebSocket.createWebSocketStream`) + `HttpsProxyAgent`. `autoMarkRead` and `autoMarkDelivery` default to `false`, emitting incoming messages in `< 5ms`.

## Quick Start

```ts
import { FcaClient, ConsoleLogger } from "@softtynet/fca-js";

const client = new FcaClient({
  proxy: "http://user:pass@1.2.3.4:8080",
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  autoMarkRead: false,
  autoMarkDelivery: false,
  autoReconnect: true,
  logger: new ConsoleLogger("info"),
});

client.on("session:update", (newAppState) => {
  // Encrypt and persist updated cookies in your host database
});

client.on("auth:invalid", (err) => {
  // Checkpoint or expired session — stop automation for this account
});

client.on("message", (msg) => {
  // Handle incoming message immediately
});

await client.loginWithAppState(appState);
await client.startListening();

await client.sendMessage({ body: "Hello!" }, threadId);

// Cleanly release all timers, sockets, and pending requests
await client.destroy();
```

## Verification & Build

```bash
npm run check-all
```

Runs `typecheck` (`strict: true`), `verify:bytenode-guard`, `vitest run`, and `tsc -p tsconfig.build.json`.
