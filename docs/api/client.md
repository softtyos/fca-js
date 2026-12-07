# `FcaClient` & Lifecycle API

## Constructor: `new FcaClient(options?)`

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `proxy` | `string` | `undefined` | HTTP/HTTPS proxy URL (`http://user:pass@host:port`) |
| `userAgent` | `string` | Random Desktop Chrome | Fixed User-Agent per account; `Sec-CH-UA` headers auto-match |
| `acceptLanguage` | `string` | `"en-US,en;q=0.9"` | `Accept-Language` header |
| `timeoutMs` | `number` | `30000` | HTTP request timeout in milliseconds |
| `maxRetries` | `number` | `3` | Retry count for transient network errors (`502/503/504`, `ECONNRESET`) |
| `autoMarkRead` | `boolean` | `false` | Automatically mark incoming threads as read (non-blocking) |
| `autoMarkDelivery` | `boolean` | `false` | Automatically send delivery receipts (non-blocking) |
| `updatePresence` | `boolean` | `false` | Send presence updates |
| `selfListen` | `boolean` | `false` | Emit messages sent by the authenticated account itself |
| `listenEvents` | `boolean` | `true` | Emit group/thread `event` deltas |
| `autoReconnect` | `boolean` | `true` | Auto-reconnect MQTT with exponential backoff + jitter |
| `keepAliveSec` | `number` | `60` | MQTT keepalive interval in seconds |
| `mqttRequestTimeoutMs` | `number` | `15000` | Timeout for Lightspeed `/ls_req` calls |
| `dedupeMaxSize` | `number` | `2000` | Max message IDs stored in `DedupeCache` |
| `dedupeTtlMs` | `number` | `600000` | TTL (10 min) for `DedupeCache` entries |
| `pageId` | `string` | `undefined` | Optional Facebook Page ID to act as |
| `logger` | `Logger` | `NoopLogger` | Structured logger (`ConsoleLogger` or custom) |
| `protocolOverrides` | `ProtocolOverrides` | `undefined` | Per-instance `doc_id` and Lightspeed overrides |

## Lifecycle Methods

### `loginWithAppState(appState)`
Imports cookies into `CookieVault`, fetches Facebook bootstrap HTML with desktop navigation headers, and extracts `userId`, `fbDtsg`, `jazoest`, `mqttEndpoint`, `region`, and `irisSeqId`.

- **Returns:** `Promise<SessionSnapshot>`

### `startListening()`
Connects `MqttTransport` over WebSocket and begins emitting realtime events.

- **Returns:** `Promise<void>`

### `stopListening()`
Disconnects the MQTT socket without destroying the `FcaClient` instance.

### `getAppState()`
Exports the current deduplicated cookie list from `CookieVault`.

- **Returns:** `Promise<AppStateCookie[]>`

### `getCurrentUserID()`
Returns the active `pageId` (if configured) or authenticated `userId`.

- **Returns:** `string`

### `destroy()`
Permanently tears down MQTT sockets, `TimerRegistry`, `CookieVault` timers, `DedupeCache`, and event listeners.

- **Returns:** `Promise<void>`
