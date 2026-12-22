import { EventEmitter } from "events";
import { CheckpointError, FcaError, SessionExpiredError, ValidationError } from "../errors/FcaError";
import { defaultLogger, type Logger } from "../logger/Logger";
import { parseBootstrapHtml } from "../protocol/bootstrapParser";
import { ProtocolRegistry, type DocIdKey, type TaskLabelKey } from "../protocol/docIds";
import { FB_ENDPOINTS } from "../protocol/endpoints";
import { DedupeCache } from "../realtime/DedupeCache";
import { MqttTransport } from "../realtime/MqttTransport";
import { TimerRegistry } from "../realtime/TimerRegistry";
import { BrowserProfile } from "../transport/BrowserProfile";
import { CookieVault } from "../transport/CookieVault";
import { HttpClient } from "../transport/HttpClient";
import type { AppStateCookie, AppStateInput, SessionSnapshot } from "../types/auth";
import type {
  ClientEventMap,
  ClientEventName,
  ConnectionState,
  FcaClientOptions,
} from "../types/client";
import type { FcaEvent } from "../types/events";
import type {
  CursorPage,
  FacebookCommentSummary,
  FacebookGroupSummary,
  FacebookPostSummary,
  FriendSummary,
  FriendsListPage,
  PostReactionType,
  SendMessagePayload,
  SendMessageResult,
  SharePostOptions,
  ThreadHistoryPage,
  ThreadSummary,
  UidLiveCheckResult,
  UserProfile,
} from "../types/models";
import { SessionContext } from "./SessionContext";
import { buildStaticApiRegistry, type FcaApiMethods } from "./apis";

/**
 * Enterprise-grade, strictly isolated Facebook Messenger SDK client.
 * 1 FcaClient instance = 1 account session (independent CookieVault, HttpClient, BrowserProfile, Proxy, MQTT, Timers).
 */
export class FcaClient {
  private readonly emitter = new EventEmitter();
  public readonly options: Readonly<FcaClientOptions>;
  public readonly logger: Logger;
  public readonly browserProfile: BrowserProfile;
  public readonly cookieVault: CookieVault;
  public readonly protocol: ProtocolRegistry;
  public readonly timerRegistry: TimerRegistry;
  public readonly dedupeCache: DedupeCache;
  public readonly httpClient: HttpClient;
  public readonly context: SessionContext;
  private readonly apis: FcaApiMethods;
  private destroyed = false;

  constructor(options: FcaClientOptions = {}) {
    this.options = Object.freeze({
      autoMarkRead: false,
      autoMarkDelivery: false,
      updatePresence: false,
      selfListen: false,
      listenEvents: true,
      autoReconnect: true,
      keepAliveSec: 60,
      timeoutMs: 30_000,
      maxRetries: 3,
      minRequestIntervalMs: 0,
      requestJitterMs: 0,
      mqttRequestTimeoutMs: 15_000,
      dtsgRefreshIntervalMs: 0,
      dtsgRefreshJitterMs: 0,
      strictFingerprint: false,
      dedupeMaxSize: 2000,
      dedupeTtlMs: 10 * 60 * 1000,
      ...options,
    });

    this.logger = this.options.logger ?? defaultLogger;
    if (!this.options.userAgent || this.options.userAgent.trim().length === 0) {
      if (this.options.strictFingerprint) {
        throw new ValidationError(
          "userAgent is required when strictFingerprint is enabled. Pass the account's real browser User-Agent."
        );
      }
      this.logger.warn(
        "No userAgent provided; pass a fixed browser userAgent per account to reduce checkpoint risk"
      );
    }
    this.browserProfile = new BrowserProfile({
      userAgent: this.options.userAgent,
      acceptLanguage: this.options.acceptLanguage,
    });
    this.protocol = new ProtocolRegistry(this.options.protocolOverrides);
    this.timerRegistry = new TimerRegistry();
    this.dedupeCache = new DedupeCache(this.options.dedupeMaxSize, this.options.dedupeTtlMs);

    this.cookieVault = new CookieVault({
      onCookiesChanged: (snapshot) => {
        if (!this.destroyed) {
          this.emitter.emit("session:update", snapshot);
        }
      },
    });

    this.httpClient = new HttpClient({
      cookieVault: this.cookieVault,
      browserProfile: this.browserProfile,
      protocol: this.protocol,
      proxy: this.options.proxy,
      timeoutMs: this.options.timeoutMs,
      maxRetries: this.options.maxRetries,
      minRequestIntervalMs: this.options.minRequestIntervalMs,
      requestJitterMs: this.options.requestJitterMs,
      logger: this.logger,
      onFatalError: (err) => this.handleFatalError(err),
    });

    this.context = new SessionContext({
      cookieVault: this.cookieVault,
      browserProfile: this.browserProfile,
      httpClient: this.httpClient,
      protocol: this.protocol,
      timerRegistry: this.timerRegistry,
      logger: this.logger,
      pageId: this.options.pageId,
    });

    this.apis = buildStaticApiRegistry(this.context);
  }

  public on<K extends ClientEventName>(event: K, listener: ClientEventMap[K]): this {
    this.emitter.on(event, listener as (...args: unknown[]) => void);
    return this;
  }

  public once<K extends ClientEventName>(event: K, listener: ClientEventMap[K]): this {
    this.emitter.once(event, listener as (...args: unknown[]) => void);
    return this;
  }

  public off<K extends ClientEventName>(event: K, listener: ClientEventMap[K]): this {
    this.emitter.off(event, listener as (...args: unknown[]) => void);
    return this;
  }

  public get connectionState(): ConnectionState {
    if (this.destroyed) return "destroyed";
    return this.context.mqttTransport?.connectionState ?? "idle";
  }

  public getCurrentUserID(): string {
    return this.context.pageId ?? this.context.userId;
  }

  public async getAppState(): Promise<AppStateCookie[]> {
    return this.cookieVault.exportAppState();
  }

  private dtsgRefreshTimer?: ReturnType<typeof setTimeout>;

  private startDtsgAutoRefresh(): void {
    this.timerRegistry.clearTimeout(this.dtsgRefreshTimer);
    this.dtsgRefreshTimer = undefined;
    const intervalMs = this.options.dtsgRefreshIntervalMs ?? 0;
    if (intervalMs <= 0) return;

    const scheduleNext = () => {
      const jitterMs = this.options.dtsgRefreshJitterMs ?? 0;
      const jitter = jitterMs > 0 ? Math.floor(Math.random() * (jitterMs + 1)) : 0;
      this.dtsgRefreshTimer = this.timerRegistry.setTimeout(() => {
        void this.refreshDtsg()
          .catch((err) => {
            this.logger.warn("Scheduled fb_dtsg refresh failed", { error: String(err) });
          })
          .finally(() => {
            if (!this.destroyed) scheduleNext();
          });
      }, intervalMs + jitter);
    };

    scheduleNext();
  }

  private async fetchBootstrapWithFallback(cookieUserId?: string) {
    const defaultHosts = [
      FB_ENDPOINTS.WWW_BASE,
      "https://web.facebook.com",
      "https://mbasic.facebook.com",
    ];
    const candidates = this.context.activeBaseUrl
      ? [this.context.activeBaseUrl, ...defaultHosts.filter((h) => h !== this.context.activeBaseUrl)]
      : defaultHosts;
    let lastError: unknown;

    for (const baseUrl of candidates) {
      try {
        const res = await this.httpClient.get<string>(`${baseUrl}/`, undefined, {
          headers: this.browserProfile.getNavigationHeaders(),
        });
        const parsed = parseBootstrapHtml(res.data, cookieUserId);
        this.context.activeBaseUrl = baseUrl;
        return parsed;
      } catch (err) {
        lastError = err;
        const code = String((err as { code?: string })?.code || "");
        const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const isDefinitiveAuthError =
          err instanceof SessionExpiredError ||
          err instanceof CheckpointError ||
          code === "SESSION_EXPIRED" ||
          code === "CHECKPOINT_REQUIRED" ||
          lower.includes("checkpoint") ||
          lower.includes("session cookies expired");
        if (isDefinitiveAuthError) {
          throw err;
        }
      }
    }

    throw lastError;
  }

  /**
   * Refreshes fb_dtsg & jazoest tokens in-place without disconnecting MQTT.
   * Ideal for 24/7 daemons running longer than 24–48 hours.
   */
  public async refreshDtsg(): Promise<{ fbDtsg: string; jazoest: string }> {
    if (this.destroyed) {
      throw new ValidationError("Cannot refresh fb_dtsg on a destroyed FcaClient instance");
    }
    const bootstrap = await this.fetchBootstrapWithFallback(this.context.userId || undefined);
    this.context.fbDtsg = bootstrap.fbDtsg;
    this.context.jazoest = bootstrap.jazoest;
    if (bootstrap.revision !== undefined) {
      this.context.revision = bootstrap.revision;
    }
    this.logger.debug("Refreshed fb_dtsg token successfully");
    return { fbDtsg: this.context.fbDtsg, jazoest: this.context.jazoest };
  }

  /**
   * Authenticates the instance using AppState cookies only (zero disk I/O).
   */
  public async loginWithAppState(appState: AppStateInput): Promise<SessionSnapshot> {
    if (this.destroyed) {
      throw new ValidationError("Cannot login on a destroyed FcaClient instance");
    }

    await this.cookieVault.importAppState(appState);
    const cookieUserId =
      (await this.cookieVault.getCookieValue("i_user")) ??
      (await this.cookieVault.getCookieValue("c_user"));

    const bootstrap = await this.fetchBootstrapWithFallback(cookieUserId);

    this.context.userId = bootstrap.userId;
    this.context.fbDtsg = bootstrap.fbDtsg;
    this.context.jazoest = bootstrap.jazoest;
    this.context.irisSeqId = bootstrap.irisSeqId;
    this.context.mqttEndpoint = bootstrap.mqttEndpoint;
    this.context.region = bootstrap.region;
    if (bootstrap.revision !== undefined) {
      this.context.revision = bootstrap.revision;
    }

    this.startDtsgAutoRefresh();

    return {
      userId: this.context.userId,
      pageId: this.context.pageId,
      fbDtsg: this.context.fbDtsg,
      jazoest: this.context.jazoest,
      irisSeqId: this.context.irisSeqId,
      mqttEndpoint: this.context.mqttEndpoint,
      region: this.context.region,
      appState: await this.getAppState(),
      capturedAt: new Date().toISOString(),
    };
  }

  private async fetchSyncSequenceId(): Promise<string | undefined> {
    try {
      const res = await this.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL_BATCH, {
        ...this.context.getBaseForm(),
        queries: JSON.stringify({
          o0: {
            doc_id: this.protocol.getDocId("MQTT_SEQ_ID_SYNC"),
            query_params: {
              limit: 1,
              before: null,
              tags: ["INBOX"],
              includeDeliveryReceipts: false,
              includeSeqID: true,
            },
          },
        }),
      });
      const text = typeof res.data === "string" ? res.data : JSON.stringify(res.data);
      const match = text.match(/"sync_sequence_id"\s*:\s*"(\d+)"/);
      if (match && match[1]) {
        this.context.irisSeqId = match[1];
        this.logger.debug("Fetched MQTT sync_sequence_id", { irisSeqId: match[1] });
        return match[1];
      }
    } catch (err) {
      this.logger.warn("Failed to fetch MQTT sync_sequence_id", { error: String(err) });
    }
    return undefined;
  }

  /**
   * Connects the MQTT realtime transport and begins emitting events immediately (non-blocking).
   */
  public async startListening(): Promise<void> {
    if (this.destroyed) {
      throw new ValidationError("Cannot start listening on a destroyed FcaClient instance");
    }
    if (!this.context.userId) {
      throw new ValidationError("Must call loginWithAppState() before startListening()");
    }

    // Facebook requires initial_titan_sequence_id in /messenger_sync_create_queue to push /t_ms deltas.
    if (!this.context.irisSeqId) {
      await this.fetchSyncSequenceId();
    }

    if (this.context.mqttTransport) {
      this.context.mqttTransport.destroy();
    }

    const transport = new MqttTransport({
      userId: this.context.userId,
      deviceId: this.options.deviceId,
      endpoint: this.context.mqttEndpoint,
      region: this.context.region,
      irisSeqId: this.context.irisSeqId,
      cookieVault: this.cookieVault,
      browserProfile: this.browserProfile,
      timerRegistry: this.timerRegistry,
      dedupeCache: this.dedupeCache,
      proxy: this.options.proxy,
      keepAliveSec: this.options.keepAliveSec,
      autoReconnect: this.options.autoReconnect,
      selfListen: this.options.selfListen,
      listenEvents: this.options.listenEvents,
      requestTimeoutMs: this.options.mqttRequestTimeoutMs,
      mqttAppId: this.protocol.mqttAppId,
      mqttCapabilities: this.protocol.mqttCapabilities,
      mqttEndpointCapabilities: this.protocol.mqttEndpointCapabilities,
      lightspeedVersionId: this.protocol.versionId,
      onVerifySession: async () => {
        const baseUrl = this.context.activeBaseUrl ?? FB_ENDPOINTS.WWW_BASE;
        await this.httpClient.get<string>(`${baseUrl}/`, undefined, {
          headers: this.browserProfile.getNavigationHeaders(),
        });
      },
      logger: this.logger,
    });

    transport.on("fatal", (err: FcaError) => {
      this.handleFatalError(err);
    });

    transport.on("state", (state: ConnectionState) => {
      this.emitter.emit("connection:state", state);
    });

    transport.on("event", (event: FcaEvent) => {
      this.emitter.emit(event.type, event);

      // Optional non-blocking background autoMarkDelivery / autoMarkRead (off by default)
      if (event.type === "message" || event.type === "message_reply") {
        if (this.options.autoMarkDelivery) {
          void this.apis.markAsDelivered(event.threadID, event.messageID).catch((err) => {
            this.logger.debug("Background markAsDelivered failed", { error: String(err) });
          });
        }
        if (this.options.autoMarkRead) {
          void this.apis.markAsRead(event.threadID, true).catch((err) => {
            this.logger.debug("Background markAsRead failed", { error: String(err) });
          });
        }
      }
    });

    this.context.mqttTransport = transport;
    await transport.connect();
  }

  public stopListening(): void {
    this.context.mqttTransport?.disconnect();
  }

  private handleFatalError(err: FcaError): void {
    this.logger.error("Fatal session error detected; stopping automation & reconnects", {
      code: err.code,
      fbErrorCode: err.fbErrorCode,
    });
    this.context.mqttTransport?.stopOnFatalError();
    this.emitter.emit("auth:invalid", err);
    this.emitter.emit("error", err);
  }

  /**
   * Releases 100% of timers, MQTT sockets, pending promises, and event listeners.
   */
  public async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    this.context.mqttTransport?.destroy();
    this.context.mqttTransport = undefined;
    this.cookieVault.clearTimers();
    this.timerRegistry.destroy();
    this.dedupeCache.clear();
    this.emitter.emit("connection:state", "destroyed");
    this.emitter.removeAllListeners();
  }

  // ---- Delegated Static API Methods ----

  public sendMessage(
    message: string | SendMessagePayload,
    threadID: string,
    replyToMessageID?: string
  ): Promise<SendMessageResult> {
    return this.apis.sendMessage(message, threadID, replyToMessageID);
  }

  public sendMessageMqtt(
    message: string | SendMessagePayload,
    threadID: string,
    replyToMessageID?: string
  ): Promise<SendMessageResult> {
    return this.apis.sendMessageMqtt(message, threadID, replyToMessageID);
  }

  public editMessage(text: string, messageID: string): Promise<void> {
    return this.apis.editMessage(text, messageID);
  }

  public unsendMessage(messageID: string): Promise<void> {
    return this.apis.unsendMessage(messageID);
  }

  public setMessageReaction(reaction: string, messageID: string): Promise<void> {
    return this.apis.setMessageReaction(reaction, messageID);
  }

  public sendTypingIndicator(threadID: string, isTyping = true): Promise<void> {
    return this.apis.sendTypingIndicator(threadID, isTyping);
  }

  public markAsRead(threadID: string, read = true): Promise<void> {
    return this.apis.markAsRead(threadID, read);
  }

  public markAsDelivered(threadID: string, messageID: string): Promise<void> {
    return this.apis.markAsDelivered(threadID, messageID);
  }

  public pinMessage(threadID: string, messageID: string, pin = true): Promise<void> {
    return this.apis.pinMessage(threadID, messageID, pin);
  }

  public shareContact(contactId: string, threadID: string, text = ""): Promise<void> {
    return this.apis.shareContact(contactId, threadID, text);
  }

  public searchStickers(query: string): Promise<unknown> {
    return this.apis.searchStickers(query);
  }

  public getThreadList(limit = 20, timestamp: number | null = null, tags = ["INBOX"]): Promise<ThreadSummary[]> {
    return this.apis.getThreadList(limit, timestamp, tags);
  }

  public getThreadInfo(threadID: string): Promise<ThreadSummary | null> {
    return this.apis.getThreadInfo(threadID);
  }

  public getThreadHistory(threadID: string, amount = 20, timestamp?: number): Promise<ThreadHistoryPage> {
    return this.apis.getThreadHistory(threadID, amount, timestamp);
  }

  public changeThreadName(threadID: string, newName: string): Promise<void> {
    return this.apis.changeThreadName(threadID, newName);
  }

  public changeNickname(threadID: string, participantID: string, nickname: string): Promise<void> {
    return this.apis.changeNickname(threadID, participantID, nickname);
  }

  public changeThreadEmoji(threadID: string, emoji: string): Promise<void> {
    return this.apis.changeThreadEmoji(threadID, emoji);
  }

  public createGroup(userIds: string[], title?: string): Promise<{ threadID: string }> {
    return this.apis.createGroup(userIds, title);
  }

  public addUserToGroup(userIds: string | string[], threadID: string): Promise<void> {
    return this.apis.addUserToGroup(userIds, threadID);
  }

  public removeUserFromGroup(userId: string, threadID: string): Promise<void> {
    return this.apis.removeUserFromGroup(userId, threadID);
  }

  public changeAdminStatus(
    threadID: string,
    adminIds: string | string[],
    isAdmin: boolean
  ): Promise<void> {
    return this.apis.changeAdminStatus(threadID, adminIds, isAdmin);
  }

  public muteThread(threadID: string, muteSeconds: number): Promise<void> {
    return this.apis.muteThread(threadID, muteSeconds);
  }

  public archiveThread(threadID: string, archive: boolean): Promise<void> {
    return this.apis.archiveThread(threadID, archive);
  }

  public deleteThread(threadID: string): Promise<void> {
    return this.apis.deleteThread(threadID);
  }

  public getUserInfo(userIds: string | string[]): Promise<Record<string, UserProfile>> {
    return this.apis.getUserInfo(userIds);
  }

  public resolvePhotoUrl(photoId: string): Promise<string | null> {
    return this.apis.resolvePhotoUrl(photoId);
  }

  public searchUsers(query: string, limit = 20): Promise<FriendSummary[]> {
    return this.apis.searchUsers(query, limit);
  }

  public blockUser(userId: string, block: boolean): Promise<void> {
    return this.apis.blockUser(userId, block);
  }

  public getFriendsList(limit = 50, cursor?: string): Promise<FriendsListPage> {
    return this.apis.getFriendsList(limit, cursor);
  }

  public getFriendRequests(limit = 20): Promise<FriendSummary[]> {
    return this.apis.getFriendRequests(limit);
  }

  public getSentFriendRequests(limit = 50, cursor?: string): Promise<FriendsListPage> {
    return this.apis.getSentFriendRequests(limit, cursor);
  }

  public cancelSentFriendRequest(userId: string): Promise<void> {
    return this.apis.cancelSentFriendRequest(userId);
  }

  public getFriendSuggestions(limit = 20): Promise<FriendSummary[]> {
    return this.apis.getFriendSuggestions(limit);
  }

  public sendFriendRequest(userId: string): Promise<void> {
    return this.apis.sendFriendRequest(userId);
  }

  public acceptFriendRequest(userId: string): Promise<void> {
    return this.apis.acceptFriendRequest(userId);
  }

  public deleteFriendRequest(userId: string): Promise<void> {
    return this.apis.deleteFriendRequest(userId);
  }

  public unfriend(userId: string): Promise<void> {
    return this.apis.unfriend(userId);
  }

  public followUser(userId: string, follow = true): Promise<unknown> {
    return this.apis.followUser(userId, follow);
  }

  public reactToPost(postOrFeedbackId: string, reaction: PostReactionType = "LIKE"): Promise<unknown> {
    return this.apis.reactToPost(postOrFeedbackId, reaction);
  }

  public commentPost(feedbackId: string, message: string): Promise<unknown> {
    return this.apis.commentPost(feedbackId, message);
  }

  public replyToComment(commentOrFeedbackId: string, message: string): Promise<unknown> {
    return this.apis.replyToComment(commentOrFeedbackId, message);
  }

  public sharePost(postId: string, options?: SharePostOptions): Promise<unknown> {
    return this.apis.sharePost(postId, options);
  }

  public createNote(text: string): Promise<unknown> {
    return this.apis.createNote(text);
  }

  public deleteNote(noteId: string): Promise<unknown> {
    return this.apis.deleteNote(noteId);
  }

  public getJoinedGroups(limit = 50, cursor?: string): Promise<CursorPage<FacebookGroupSummary>> {
    return this.apis.getJoinedGroups(limit, cursor);
  }

  public searchGroups(keyword: string, limit = 25, cursor?: string): Promise<CursorPage<FacebookGroupSummary>> {
    return this.apis.searchGroups(keyword, limit, cursor);
  }

  public getGroupInfo(groupId: string): Promise<FacebookGroupSummary | null> {
    return this.apis.getGroupInfo(groupId);
  }

  public joinGroup(groupId: string, answers?: Array<{ questionId: string; answer: string }>): Promise<unknown> {
    return this.apis.joinGroup(groupId, answers);
  }

  public leaveGroup(groupId: string): Promise<unknown> {
    return this.apis.leaveGroup(groupId);
  }

  public inviteFriendsToGroup(groupId: string, userIds: string[]): Promise<unknown> {
    return this.apis.inviteFriendsToGroup(groupId, userIds);
  }

  public getGroupFeed(groupId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    return this.apis.getGroupFeed(groupId, limit, cursor);
  }

  public likePage(pageId: string, like = true): Promise<unknown> {
    return this.apis.likePage(pageId, like);
  }

  public followPage(pageId: string, follow = true): Promise<unknown> {
    return this.apis.followPage(pageId, follow);
  }

  public inviteFriendsToLikePage(pageId: string, userIds: string[]): Promise<unknown> {
    return this.apis.inviteFriendsToLikePage(pageId, userIds);
  }

  public getPageFeed(pageId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    return this.apis.getPageFeed(pageId, limit, cursor);
  }

  public getProfileFeed(userId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    return this.apis.getProfileFeed(userId, limit, cursor);
  }

  public getPostReactors(postOrFeedbackId: string, limit = 50, cursor?: string): Promise<CursorPage<FriendSummary>> {
    return this.apis.getPostReactors(postOrFeedbackId, limit, cursor);
  }

  public getPostComments(
    postOrFeedbackId: string,
    limit = 50,
    cursor?: string,
    includeHidden = true
  ): Promise<CursorPage<FacebookCommentSummary>> {
    return this.apis.getPostComments(postOrFeedbackId, limit, cursor, includeHidden);
  }

  public getGroupMembers(groupId: string, limit = 50, cursor?: string): Promise<CursorPage<FriendSummary>> {
    return this.apis.getGroupMembers(groupId, limit, cursor);
  }

  public checkUidLiveStatus(uids: string | string[], concurrency = 10): Promise<UidLiveCheckResult[]> {
    return this.apis.checkUidLiveStatus(uids, concurrency);
  }

  public callGraphQL<T = Record<string, unknown>>(
    docIdOrKey: DocIdKey | string,
    variables: Record<string, unknown> = {}
  ): Promise<T> {
    return this.apis.callGraphQL<T>(docIdOrKey, variables);
  }

  public callLightspeed(
    taskLabelOrKey: TaskLabelKey | string,
    payload: Record<string, unknown>,
    queueName: string,
    timeoutMs?: number
  ): Promise<unknown> {
    return this.apis.callLightspeed(taskLabelOrKey, payload, queueName, timeoutMs);
  }
}
