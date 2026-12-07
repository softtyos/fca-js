# Threads, Users & Social APIs

## Threads

### `getThreadList(limit?, timestamp?, tags?)`
Fetches recent threads from the user's inbox (or `"ARCHIVED"`, `"PENDING"`, `"OTHER"`).

```ts
const threads = await client.getThreadList(20, null, ["INBOX"]);
for (const t of threads) {
  console.log(t.threadID, t.name, t.unreadCount, t.snippet);
}
```

### `getThreadInfo(threadID)`
Fetches full metadata for a single thread (participants, nicknames, admins, emoji, color, approval mode).

```ts
const info = await client.getThreadInfo(threadID);
```

### `getThreadHistory(threadID, amount?, timestamp?)`
Fetches paginated message history for a thread.

```ts
const page = await client.getThreadHistory(threadID, 30);
console.log(page.messages);
```

### Group Customizations (MQTT Lightspeed)
```ts
await client.changeThreadName(threadID, "Engineering Team");
await client.changeNickname(threadID, participantID, "Tech Lead");
await client.changeThreadEmoji(threadID, "🚀");
```

---

## Users

### `getUserInfo(userIds)`
Fetches normalized `UserProfile` records for one or multiple Facebook user IDs.

```ts
const profiles = await client.getUserInfo(["1000123456789", "1000987654321"]);
console.log(profiles["1000123456789"].name);
```

### `resolvePhotoUrl(photoId)`
Resolves the direct CDN URL for a Messenger photo attachment ID.

```ts
const url = await client.resolvePhotoUrl(photoId);
```

---

## Social

### `followUser(userId, follow?)`
Follows (`true`) or unfollows (`false`) a user.

### `commentPost(feedbackId, message)`
Posts a comment on a Facebook post using its GraphQL `feedbackId`.

### `createNote(text)` & `deleteNote(noteId)`
Creates or deletes a Messenger Note.
