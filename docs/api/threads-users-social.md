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

### Group Management & Thread Controls
```ts
const { threadID } = await client.createGroup(["1000111", "1000222"], "Sales Team");
await client.addUserToGroup(["1000333"], threadID);
await client.removeUserFromGroup("1000333", threadID);
await client.changeAdminStatus(threadID, "1000111", true);
await client.muteThread(threadID, -1); // -1 = mute forever, 0 = unmute
await client.archiveThread(threadID, true);
await client.deleteThread(threadID);

await client.changeThreadName(threadID, "Engineering Team");
await client.changeNickname(threadID, participantID, "Tech Lead");
await client.changeThreadEmoji(threadID, "🚀");
```

---

## Friends

```ts
const page = await client.getFriendsList(50);
const requests = await client.getFriendRequests(20);
const suggestions = await client.getFriendSuggestions(20);

await client.sendFriendRequest("1000123456789");
await client.acceptFriendRequest("1000123456789");
await client.deleteFriendRequest("1000123456789");
await client.unfriend("1000123456789");
```

---

## Users

### `getUserInfo(userIds)`
Fetches normalized `UserProfile` records in chunks of max 10 IDs per request, with automatic GraphQL fallback for newer `615...` UIDs.

```ts
const profiles = await client.getUserInfo(["1000123456789", "61572936452212"]);
console.log(profiles["61572936452212"].name);
```

### `searchUsers(query, limit?)` & `blockUser(userId, block)`
```ts
const matches = await client.searchUsers("Nguyen Van A", 10);
await client.blockUser("1000123456789", true);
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
