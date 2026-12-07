# `FcaClient` API Reference

## Constructor Options (`FcaClientOptions`)

- `proxy?: string` — HTTP/HTTPS proxy URL (e.g. `http://user:pass@host:port`)
- `userAgent?: string` — Fixed Desktop Chrome User-Agent per account
- `autoMarkRead?: boolean` — Default `false`
- `autoMarkDelivery?: boolean` — Default `false`
- `autoReconnect?: boolean` — Default `true` (automatically halted on fatal errors)
- `selfListen?: boolean` — Default `false`
- `listenEvents?: boolean` — Default `true`
- `logger?: Logger` — Default `NoopLogger`
- `protocolOverrides?: ProtocolOverrides` — Override any GraphQL `doc_id` or Lightspeed constant at runtime

## Events

- `session:update` — `(appState: AppStateCookie[]) => void`
- `auth:invalid` — `(error: FcaError) => void`
- `connection:state` — `(state: ConnectionState) => void`
- `message` / `message_reply` — `(event: IncomingMessageEvent) => void`
- `message_unsend` / `message_reaction` / `read_receipt` / `typ` / `presence` / `event`

## Methods

### Lifecycle
- `loginWithAppState(appState): Promise<SessionSnapshot>`
- `startListening(): Promise<void>`
- `stopListening(): void`
- `getAppState(): Promise<AppStateCookie[]>`
- `getCurrentUserID(): string`
- `destroy(): Promise<void>`

### Messaging
- `sendMessage(message, threadID, replyToMessageID?): Promise<SendMessageResult>`
- `sendMessageMqtt(message, threadID, replyToMessageID?): Promise<SendMessageResult>`
- `editMessage(text, messageID): Promise<void>`
- `unsendMessage(messageID): Promise<void>`
- `setMessageReaction(reaction, messageID): Promise<void>`
- `sendTypingIndicator(threadID, isTyping?): Promise<void>`
- `markAsRead(threadID, read?): Promise<void>`
- `markAsDelivered(threadID, messageID): Promise<void>`
- `pinMessage(threadID, messageID, pin?): Promise<void>`
- `shareContact(contactId, threadID, text?): Promise<void>`
- `searchStickers(query): Promise<unknown>`

### Threads, Users & Social
- `getThreadList(limit?, timestamp?, tags?): Promise<ThreadSummary[]>`
- `getThreadInfo(threadID): Promise<ThreadSummary | null>`
- `getThreadHistory(threadID, amount?, timestamp?): Promise<ThreadHistoryPage>`
- `changeThreadName(threadID, newName): Promise<void>`
- `changeNickname(threadID, participantID, nickname): Promise<void>`
- `changeThreadEmoji(threadID, emoji): Promise<void>`
- `getUserInfo(userIds): Promise<Record<string, UserProfile>>`
- `resolvePhotoUrl(photoId): Promise<string | null>`
- `followUser(userId, follow?): Promise<unknown>`
- `commentPost(feedbackId, message): Promise<unknown>`
- `createNote(text): Promise<unknown>`
- `deleteNote(noteId): Promise<unknown>`
