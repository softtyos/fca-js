# `@softtynet/fca-js`

[![npm version](https://img.shields.io/npm/v/@softtynet/fca-js.svg)](https://www.npmjs.com/package/@softtynet/fca-js)
[![CI](https://github.com/softtyos/fca-js/actions/workflows/ci.yml/badge.svg)](https://github.com/softtyos/fca-js/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE-MIT)

Enterprise-grade **Facebook Messenger Protocol SDK** written in **TypeScript**, compiled to **pure CommonJS**, engineered for **24/7 multi-account isolation**, **Zero-Port outbound networking**, **Zero Disk I/O**, and **Bytenode V8 Bytecode compatibility**.

> **Documentation:** [https://softtyos.github.io/fca-js/](https://softtyos.github.io/fca-js/)

---

## Key Features

- **Strict Per-Instance Isolation**: Every `FcaClient` owns its own `CookieVault` (`tough-cookie`), `HttpClient` (`axios` + `HttpsProxyAgent` with `proxy: false`), `BrowserProfile`, `MqttTransport`, `TimerRegistry`, and `DedupeCache`. Run 100+ accounts in one Node.js process with zero cross-contamination.
- **100% Static Top-Level Imports**: Zero `fs.readdirSync` + dynamic `require()`, zero dynamic `import()`. Safe for Electron `app.asar`, bundlers, and `bytenode` `.jsc` compilation.
- **Zero-Port & Zero Disk I/O**: Outbound-only connections to `*.facebook.com` and `*.messenger.com`. Cookies live in RAM and emit `session:update` events for host-side AES-256 storage.
- **Consistent Browser Fingerprint**: `BrowserProfile` keeps `User-Agent`, `Sec-CH-UA`, `Sec-CH-UA-Platform`, and navigation headers 100% synchronized across HTTP and WebSocket/MQTT.
- **Fail-Fast Checkpoint & Session Protection**: `errorClassifier` detects checkpoints (`1357004`, `/checkpoint/`), expired sessions (`1357001`, `190`, `/login`), and temporary blocks (`368`), immediately halting auto-reconnect and emitting `auth:invalid`.
- **Non-Blocking Realtime MQTT**: Powered by `mqtt` v5 + `ws` (`WebSocket.createWebSocketStream`) + `HttpsProxyAgent`. `autoMarkRead` and `autoMarkDelivery` default to `false`, emitting incoming messages in `< 5ms`.
- **Silent & Redacted Structured Logger**: Defaults to `NoopLogger`; `ConsoleLogger` automatically redacts `c_user`, `xs`, `fr`, `datr`, `sb`, `fb_dtsg`, and `Cookie` headers.

---

## Installation

```bash
npm install @softtynet/fca-js
```

Requires **Node.js >= 20.0.0**.

---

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
  // Encrypt and persist updated cookies in your database
});

client.on("auth:invalid", (err) => {
  // Checkpoint or expired session — stop automation for this account
});

client.on("message", (msg) => {
  // Handle incoming message immediately (< 5ms)
});

await client.loginWithAppState(appState);
await client.startListening();

await client.sendMessage({ body: "Hello!" }, threadId);

// Cleanly release 100% of timers, sockets, and pending requests
await client.destroy();
```

---

## API Overview

| Domain | Methods |
| :--- | :--- |
| **Lifecycle** | `loginWithAppState()`, `startListening()`, `stopListening()`, `getAppState()`, `getCurrentUserID()`, `destroy()` |
| **Messaging** | `sendMessage()`, `sendMessageMqtt()`, `editMessage()`, `unsendMessage()`, `setMessageReaction()`, `sendTypingIndicator()`, `markAsRead()`, `markAsDelivered()`, `pinMessage()`, `shareContact()`, `searchStickers()` |
| **Threads** | `getThreadList()`, `getThreadInfo()`, `getThreadHistory()`, `changeThreadName()`, `changeNickname()`, `changeThreadEmoji()` |
| **Users** | `getUserInfo()`, `resolvePhotoUrl()` |
| **Social** | `followUser()`, `commentPost()`, `createNote()`, `deleteNote()` |

---

## Development & Verification

```bash
npm run check-all   # typecheck + verify:bytenode-guard + vitest + build
npm run docs:dev    # preview VitePress documentation locally
```

## License

MIT © [SofttyOS](https://github.com/softtyos/fca-js)
