# All `FcaClient` Methods (Auto-Generated)

> This page is automatically generated from `src/core/FcaClient.ts` via `npm run docs:gen`.

Total public methods: **50**

| Method | Signature | Return Type |
| :--- | :--- | :--- |
| `on` | `on<K extends ClientEventName>(event: K, listener: ClientEventMap[K])` | `this` |
| `once` | `once<K extends ClientEventName>(event: K, listener: ClientEventMap[K])` | `this` |
| `off` | `off<K extends ClientEventName>(event: K, listener: ClientEventMap[K])` | `this` |
| `getCurrentUserID` | `getCurrentUserID()` | `string` |
| `getAppState` | `getAppState()` | `Promise<AppStateCookie[]>` |
| `refreshDtsg` | `refreshDtsg()` | `Promise<` |
| `loginWithAppState` | `loginWithAppState(appState: AppStateInput)` | `Promise<SessionSnapshot>` |
| `startListening` | `startListening()` | `Promise<void>` |
| `stopListening` | `stopListening()` | `void` |
| `destroy` | `destroy()` | `Promise<void>` |
| `sendMessage` | `sendMessage(message: string \| SendMessagePayload, threadID: string, replyToMessageID?: string)` | `Promise<SendMessageResult>` |
| `sendMessageMqtt` | `sendMessageMqtt(message: string \| SendMessagePayload, threadID: string, replyToMessageID?: string)` | `Promise<SendMessageResult>` |
| `editMessage` | `editMessage(text: string, messageID: string)` | `Promise<void>` |
| `unsendMessage` | `unsendMessage(messageID: string)` | `Promise<void>` |
| `setMessageReaction` | `setMessageReaction(reaction: string, messageID: string)` | `Promise<void>` |
| `sendTypingIndicator` | `sendTypingIndicator(threadID: string, isTyping = true)` | `Promise<void>` |
| `markAsRead` | `markAsRead(threadID: string, read = true)` | `Promise<void>` |
| `markAsDelivered` | `markAsDelivered(threadID: string, messageID: string)` | `Promise<void>` |
| `pinMessage` | `pinMessage(threadID: string, messageID: string, pin = true)` | `Promise<void>` |
| `shareContact` | `shareContact(contactId: string, threadID: string, text = "")` | `Promise<void>` |
| `searchStickers` | `searchStickers(query: string)` | `Promise<unknown>` |
| `getThreadList` | `getThreadList(limit = 20, timestamp: number \| null = null, tags = ["INBOX"])` | `Promise<ThreadSummary[]>` |
| `getThreadInfo` | `getThreadInfo(threadID: string)` | `Promise<ThreadSummary \| null>` |
| `getThreadHistory` | `getThreadHistory(threadID: string, amount = 20, timestamp?: number)` | `Promise<ThreadHistoryPage>` |
| `changeThreadName` | `changeThreadName(threadID: string, newName: string)` | `Promise<void>` |
| `changeNickname` | `changeNickname(threadID: string, participantID: string, nickname: string)` | `Promise<void>` |
| `changeThreadEmoji` | `changeThreadEmoji(threadID: string, emoji: string)` | `Promise<void>` |
| `createGroup` | `createGroup(userIds: string[], title?: string)` | `Promise<` |
| `addUserToGroup` | `addUserToGroup(userIds: string \| string[], threadID: string)` | `Promise<void>` |
| `removeUserFromGroup` | `removeUserFromGroup(userId: string, threadID: string)` | `Promise<void>` |
| `changeAdminStatus` | `changeAdminStatus(threadID: string, adminIds: string \| string[], isAdmin: boolean)` | `Promise<void>` |
| `muteThread` | `muteThread(threadID: string, muteSeconds: number)` | `Promise<void>` |
| `archiveThread` | `archiveThread(threadID: string, archive: boolean)` | `Promise<void>` |
| `deleteThread` | `deleteThread(threadID: string)` | `Promise<void>` |
| `getUserInfo` | `getUserInfo(userIds: string \| string[])` | `Promise<Record<string, UserProfile>>` |
| `resolvePhotoUrl` | `resolvePhotoUrl(photoId: string)` | `Promise<string \| null>` |
| `searchUsers` | `searchUsers(query: string, limit = 20)` | `Promise<FriendSummary[]>` |
| `blockUser` | `blockUser(userId: string, block: boolean)` | `Promise<void>` |
| `getFriendsList` | `getFriendsList(limit = 50, cursor?: string)` | `Promise<FriendsListPage>` |
| `getFriendRequests` | `getFriendRequests(limit = 20)` | `Promise<FriendSummary[]>` |
| `getFriendSuggestions` | `getFriendSuggestions(limit = 20)` | `Promise<FriendSummary[]>` |
| `sendFriendRequest` | `sendFriendRequest(userId: string)` | `Promise<void>` |
| `acceptFriendRequest` | `acceptFriendRequest(userId: string)` | `Promise<void>` |
| `deleteFriendRequest` | `deleteFriendRequest(userId: string)` | `Promise<void>` |
| `unfriend` | `unfriend(userId: string)` | `Promise<void>` |
| `followUser` | `followUser(userId: string, follow = true)` | `Promise<unknown>` |
| `commentPost` | `commentPost(feedbackId: string, message: string)` | `Promise<unknown>` |
| `createNote` | `createNote(text: string)` | `Promise<unknown>` |
| `deleteNote` | `deleteNote(noteId: string)` | `Promise<unknown>` |
| `callLightspeed` | `callLightspeed(taskLabelOrKey: TaskLabelKey \| string, payload: Record<string, unknown>, queueName: string, timeoutMs?: number)` | `Promise<unknown>` |
