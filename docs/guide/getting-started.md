# Getting Started

## Installation

```bash
npm install @softtynet/fca-js
```

**Requirements:** Node.js `>= 20.0.0`.

## Supported `appState` Formats

`loginWithAppState()` accepts:
1. Standard FCA `appState` JSON array (`[{ key, value, domain, path, ... }]`)
2. Browser extension / Cookie-Editor JSON array (`[{ name, value, domain, expirationDate, ... }]`)
3. Wrapped extension export (`[{ url: "https://www.facebook.com", cookies: [...] }]`)
4. Either a parsed array or a raw JSON string.

> Direct `email`/`password` login is intentionally removed to prevent instant checkpoints.

## Quick Start

```ts
import { FcaClient, ConsoleLogger } from "@softtynet/fca-js";

const client = new FcaClient({
  proxy: "http://user:pass@1.2.3.4:8080",
  autoMarkRead: false,
  autoMarkDelivery: false,
  autoReconnect: true,
  logger: new ConsoleLogger("info"),
});

client.on("session:update", (newAppState) => {
  // Encrypt with AES-256 and persist in your database
});

client.on("auth:invalid", (err) => {
  // Checkpoint or expired session — stop automation immediately
});

client.on("message", (msg) => {
  console.log(`[${msg.threadID}] ${msg.senderID}: ${msg.body}`);
});

await client.loginWithAppState(appState);
await client.startListening();

await client.sendMessage({ body: "Hello!" }, threadId);

await client.destroy();
```
