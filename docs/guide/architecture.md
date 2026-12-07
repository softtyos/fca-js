# 4-Layer Architecture

`@softtynet/fca-js` v4.0 is built on a strict 4-layer architecture with zero global mutable state.

```text
src/
├── core/        # FcaClient, SessionContext, Static API Registry (messaging, threads, users, social)
├── transport/   # BrowserProfile, CookieVault (tough-cookie), HttpClient (axios + HttpsProxyAgent)
├── protocol/    # endpoints, ProtocolRegistry (doc_ids), bootstrapParser, modular response/delta parsers
└── realtime/    # MqttTransport (mqtt v5 + ws), RealtimeGatewayStream, TimerRegistry, DedupeCache
```

## Core Invariants

1. **100% Static Top-Level Imports (Bytenode-Safe)**
   - No `fs.readdirSync` + dynamic `require()`, no dynamic `import()`.
   - Enforced in CI by `npm run verify:bytenode-guard`.
2. **Zero-Port Outbound Only**
   - Never opens any HTTP/TCP server port. Outbound-only connections to `*.facebook.com`, `*.messenger.com`, and `*.fbcdn.net`.
3. **Zero Disk I/O**
   - The SDK never reads or writes `appstate.json` or debug files to disk. All session state lives in RAM and is emitted via `session:update` for host-side encrypted storage.
4. **Strict Per-Instance Isolation**
   - Every `FcaClient` has its own `CookieVault`, `HttpClient`, `HttpsProxyAgent`, `BrowserProfile`, `MqttTransport`, `TimerRegistry`, and `DedupeCache`.
5. **Consistent Browser Fingerprint**
   - `BrowserProfile` derives `Sec-CH-UA`, `Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`, and navigation headers directly from the configured `userAgent` so HTTP and WebSocket headers always match 1:1.
6. **Zero Memory Leaks**
   - Every `setTimeout`, `setInterval`, `sleep()`, pending `/ls_req` promise, and socket is tracked and torn down on `await client.destroy()`.
