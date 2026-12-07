# Messaging APIs

All messaging methods are **Promise-first** and available directly on `FcaClient`.

## `sendMessage(message, threadID, replyToMessageID?)`

Sends a text message, attachment(s), sticker, emoji, or mention over HTTP Mercury.

```ts
import fs from "fs";

// 1. Plain text
const res = await client.sendMessage("Hello!", "1000123456789");

// 2. Reply to a specific message with mentions
await client.sendMessage(
  {
    body: "Hey @Alice, check this out!",
    mentions: [{ tag: "@Alice", id: "1000987654321" }],
  },
  threadID,
  replyToMessageID
);

// 3. Send with Buffer or Readable stream attachment
await client.sendMessage(
  {
    body: "Here is the report",
    attachment: {
      stream: fs.createReadStream("./report.pdf"),
      filename: "report.pdf",
      contentType: "application/pdf",
    },
  },
  threadID
);
```

- **Returns:** `Promise<SendMessageResult>` (`{ threadID, messageID, timestamp }`)

## `sendMessageMqtt(message, threadID, replyToMessageID?)`

Sends a message via Lightspeed MQTT (`/ls_req`) when connected, automatically falling back to HTTP `sendMessage()` if MQTT is not active.

## `editMessage(text, messageID)`

Edits an existing message via Lightspeed MQTT (`EDIT_MESSAGE`). Requires an active MQTT connection.

```ts
await client.editMessage("Updated message text", messageID);
```

## `unsendMessage(messageID)`

Unsends/recalls a message by ID.

```ts
await client.unsendMessage(messageID);
```

## `setMessageReaction(reaction, messageID)`

Adds a reaction emoji (or passes `""` to remove an existing reaction).

```ts
await client.setMessageReaction("❤️", messageID);
await client.setMessageReaction("", messageID); // remove reaction
```

## `sendTypingIndicator(threadID, isTyping?)`

```ts
await client.sendTypingIndicator(threadID, true);
await client.sendTypingIndicator(threadID, false);
```

## `markAsRead(threadID, read?)` & `markAsDelivered(threadID, messageID)`

```ts
await client.markAsRead(threadID, true);
await client.markAsDelivered(threadID, messageID);
```

## `pinMessage(threadID, messageID, pin?)`

Pins (`pin = true`) or unpins (`pin = false`) a message in a thread via Lightspeed MQTT. Zero disk writes.

## `shareContact(contactId, threadID, text?)`

Shares a Facebook contact card into a thread via Lightspeed MQTT.

## `searchStickers(query)`

Searches Facebook stickers via GraphQL (`STICKER_SEARCH`).
