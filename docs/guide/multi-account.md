# Multi-Account & Isolation

`@softtynet/fca-js` enforces **1 `FcaClient` instance = 1 account session**. There is zero global or module-level mutable state.

## Per-Instance Components

Each `FcaClient` owns:
- `CookieVault` (dedicated `tough-cookie` `CookieJar`, synced across `.facebook.com` and `.messenger.com`)
- `BrowserProfile` (consistent `User-Agent`, `Sec-CH-UA`, `Sec-CH-UA-Platform`)
- `HttpClient` (`axios` with `proxy: false` + dedicated `HttpsProxyAgent`)
- `MqttTransport` (`mqtt` v5 + `ws` `createWebSocketStream` + dedicated `HttpsProxyAgent`)
- `TimerRegistry` & `DedupeCache`

## Clean Lifecycle

Always call `await client.destroy()` when stopping an account worker or moving it to standby. This immediately clears:
- All `setTimeout` / `setInterval` handles (`timerRegistry.activeCount === 0`)
- Active MQTT & WebSocket connections
- Pending `/ls_req` promises (rejected with `MQTT_DISCONNECTED`)
- All event listeners
