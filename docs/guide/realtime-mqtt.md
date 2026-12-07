# Realtime MQTT & Events

Calling `await client.startListening()` opens an isolated MQTT-over-WebSocket (`MQIsdp` v3) connection through `ws` (`WebSocket.createWebSocketStream`) and `HttpsProxyAgent`.

## Non-Blocking Message Delivery

Unlike legacy FCA forks that force `autoMarkRead: true` and sleep 1.5–7 seconds before emitting messages, `@softtynet/fca-js`:
- Defaults to `autoMarkRead: false`, `autoMarkDelivery: false`, `updatePresence: false`.
- Emits `message` and `message_reply` events **immediately (< 5ms)** after parsing.
- Deduplicates messages using a bounded LRU+TTL `DedupeCache` (`maxSize: 2000`, `ttlMs: 600_000`) so reconnects never cause duplicate processing.

## Event Payloads

| Event Name | Payload Type | Description |
| :--- | :--- | :--- |
| `message` | `IncomingMessageEvent` | New text/attachment message |
| `message_reply` | `IncomingMessageEvent` | Reply to an existing message (includes `messageReply`) |
| `message_unsend` | `MessageUnsendEvent` | Message recalled/unsent by sender |
| `message_reaction` | `MessageReactionEvent` | Reaction added or removed |
| `read_receipt` | `ReadReceiptEvent` | Participant read the thread |
| `typ` | `TypingEvent` | Typing indicator (`isTyping: true/false`) |
| `presence` | `PresenceEvent` | User online/offline status update |
| `event` | `ThreadEvent` | Group thread events (rename, add/remove member, admin text) |
| `connection:state` | `ConnectionState` | `"idle" \| "connecting" \| "connected" \| "reconnecting" \| "disconnected" \| "destroyed"` |
| `session:update` | `AppStateCookie[]` | Debounced notification when core cookies rotate |
| `auth:invalid` | `FcaError` | Fatal session error (checkpoint or expired session) |

## Listening Example

```ts
client.on("connection:state", (state) => {
  console.log("MQTT state:", state);
});

client.on("message", (msg) => {
  console.log({
    threadID: msg.threadID,
    senderID: msg.senderID,
    body: msg.body,
    attachments: msg.attachments,
    mentions: msg.mentions,
  });
});

client.on("message_reaction", (rx) => {
  console.log(`${rx.userID} reacted ${rx.reaction} on ${rx.messageID}`);
});

await client.startListening();
```
