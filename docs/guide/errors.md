# Errors, Checkpoints & Logging

## `FcaError` Taxonomy

Every error thrown or emitted by the SDK is an instance of `FcaError` with structured metadata (`code`, `isFatal`, `shouldStopAutomation`, `fbErrorCode`, `fbErrorSubcode`, `retryAfterMs`).

| Error Code | Subclass | `isFatal` | `shouldStopAutomation` | Typical Cause |
| :--- | :--- | :---: | :---: | :--- |
| `CHECKPOINT_REQUIRED` | `CheckpointError` | `true` | `true` | Redirect to `/checkpoint/` or FB code `1357004` |
| `SESSION_EXPIRED` | `SessionExpiredError` | `true` | `true` | Redirect to `/login` or FB code `1357001` / `190` |
| `ACCOUNT_RESTRICTED` | `AccountRestrictedError` | `false` | `true` | Temporary spam/action block (FB code `368`) |
| `RATE_LIMITED` | `RateLimitError` | `false` | `false` | HTTP `429` or GraphQL rate limit (`4`, `17`, `32`, `613`) |
| `MQTT_DISCONNECTED` | `MqttDisconnectedError` | `false` | `false` | MQTT socket closed or publish failed |
| `PROTOCOL_PARSE_ERROR` | `ProtocolParseError` | `false` | `false` | Meta changed HTML/JSON schema or `doc_id` expired |
| `NETWORK_ERROR` | `NetworkError` | `false` | `false` | Proxy unreachable or `ECONNRESET` / `502` / `503` |
| `TIMEOUT_ERROR` | `FcaError` | `false` | `false` | HTTP or MQTT `/ls_req` timeout |
| `VALIDATION_ERROR` | `ValidationError` | `false` | `false` | Invalid input arguments (e.g. missing `threadID`) |

### Automatic Kill-Switch

When `HttpClient` or `MqttTransport` encounters an error with `isFatal === true`:
1. `MqttTransport` permanently stops `autoReconnect`.
2. `FcaClient` emits `auth:invalid` with the `FcaError`.
3. Your host application should mark the account as needing re-authentication and stop scheduling jobs for it.

## Silent & Redacted Structured Logger

By default, `FcaClient` uses `NoopLogger` (zero console output). You can pass `new ConsoleLogger("info")` or any custom logger implementing the `Logger` interface (`debug`, `info`, `warn`, `error`).

Built-in redaction automatically replaces sensitive keys (`c_user`, `i_user`, `xs`, `fr`, `datr`, `sb`, `fb_dtsg`, `cookie`, `set-cookie`, `authorization`, `password`, `token`) with `[REDACTED]`.
