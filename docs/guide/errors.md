# Errors & Security

## Typed `FcaError` Codes

| Code | `isFatal` | `shouldStopAutomation` | Meaning |
| :--- | :---: | :---: | :--- |
| `CHECKPOINT_REQUIRED` | `true` | `true` | Account hit `/checkpoint/` or error `1357004` |
| `SESSION_EXPIRED` | `true` | `true` | Cookies expired, redirected to `/login`, or error `1357001`/`190` |
| `ACCOUNT_RESTRICTED` | `false` | `true` | Temporary spam/action block (error `368`) |
| `RATE_LIMITED` | `false` | `false` | HTTP `429` or GraphQL rate limit |
| `MQTT_DISCONNECTED` | `false` | `false` | MQTT socket closed or publish failed |
| `PROTOCOL_PARSE_ERROR` | `false` | `false` | Unexpected HTML/JSON structure or stale `doc_id` |
| `NETWORK_ERROR` | `false` | `false` | Proxy or network failure |
| `TIMEOUT_ERROR` | `false` | `false` | Request or MQTT response timeout |
| `VALIDATION_ERROR` | `false` | `false` | Invalid caller arguments |

## Redacted Structured Logging

By default, `FcaClient` uses `NoopLogger` (silent). When passing `ConsoleLogger` or a custom `Logger`, sensitive fields (`c_user`, `xs`, `fr`, `datr`, `sb`, `fb_dtsg`, `Cookie`, `Set-Cookie`) are automatically replaced with `[REDACTED]`.
