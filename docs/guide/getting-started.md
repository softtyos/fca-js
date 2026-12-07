# Getting Started

`@softtynet/fca-js` is an enterprise-grade Facebook Messenger Protocol SDK written in **TypeScript** and compiled to **pure CommonJS**. It is designed for 24/7 production worker daemons, CRM integrations, and Electron applications compiled with V8 Bytecode (`bytenode`).

## Requirements

- **Node.js**: `>= 20.0.0`
- **Authentication**: Valid Facebook session cookies (`appState`). Direct `email`/`password` login is intentionally removed to prevent instant checkpoints.

## Installation

```bash
npm install @softtynet/fca-js
```

## Supported `appState` Formats

`loginWithAppState()` automatically normalizes all common cookie export formats and synchronizes core session cookies (`c_user`, `i_user`, `xs`, `fr`, `datr`, `sb`, `presence`, `wd`) across both `.facebook.com` and `.messenger.com`.

### 1. Standard FCA Format (`key` / `value`)
```json
[
  { "key": "c_user", "value": "1000123456789", "domain": ".facebook.com", "path": "/" },
  { "key": "xs", "value": "42%3A...", "domain": ".facebook.com", "path": "/" }
]
```

### 2. Cookie-Editor / J2Team Format (`name` / `value` / `expirationDate`)
```json
[
  { "name": "c_user", "value": "1000123456789", "domain": ".facebook.com", "path": "/", "expirationDate": 1800000000 },
  { "name": "xs", "value": "42%3A...", "domain": ".facebook.com", "path": "/", "expirationDate": 1800000000 }
]
```

### 3. Wrapped Browser Extension Export (`{ url, cookies }`)
```json
[
  {
    "url": "https://www.facebook.com",
    "cookies": [
      { "name": "c_user", "value": "1000123456789", "domain": ".facebook.com", "path": "/" }
    ]
  }
]
```

You may pass either the parsed array or the raw JSON string directly to `loginWithAppState()`.

## Quick Start (TypeScript / ESM)

```ts
import { FcaClient, ConsoleLogger } from "@softtynet/fca-js";

async function main() {
  const client = new FcaClient({
    proxy: "http://user:pass@1.2.3.4:8080",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    autoMarkRead: false,
    autoMarkDelivery: false,
    autoReconnect: true,
    logger: new ConsoleLogger("info"),
  });

  // Persist rotated cookies in your database (RAM-only inside SDK)
  client.on("session:update", (newAppState) => {
    saveEncryptedAppState(accountId, newAppState);
  });

  // Kill-switch on checkpoint or expired session
  client.on("auth:invalid", (err) => {
    console.error("Session invalidated:", err.code, err.message);
  });

  // Real-time incoming messages (< 5ms latency)
  client.on("message", async (msg) => {
    if (msg.body === "!ping") {
      await client.sendMessage("pong!", msg.threadID, msg.messageID);
    }
  });

  const snapshot = await client.loginWithAppState(appState);
  console.log("Authenticated as:", snapshot.userId, "Region:", snapshot.region);

  await client.startListening();
}

main();
```

## CommonJS / Legacy `login()` Wrapper

If you are migrating from an older FCA fork, the `login()` helper is exported and delegates to an isolated `FcaClient`:

```js
const { login } = require("@softtynet/fca-js");

login({ appState }, { proxy: "http://1.2.3.4:8080" }, async (err, client) => {
  if (err) return console.error(err);
  await client.startListening();
  client.on("message", (msg) => console.log(msg.body));
});
```
