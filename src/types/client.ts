import type { Logger } from "../logger/Logger";
import type { FcaError } from "../errors/FcaError";
import type { AppStateCookie, ProtocolOverrides } from "./auth";
import type {
  IncomingMessageEvent,
  MessageReactionEvent,
  MessageUnsendEvent,
  PresenceEvent,
  ReadReceiptEvent,
  ThreadEvent,
  TypingEvent,
} from "./events";

export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "destroyed";

export interface FcaClientOptions {
  proxy?: string;
  userAgent?: string;
  /**
   * When true, throws ValidationError if `userAgent` is not explicitly provided.
   * Recommended in production so every account uses its real, pinned browser User-Agent.
   */
  strictFingerprint?: boolean;
  /**
   * Persistent browser-like UUID v4 device identifier sent during MQTT handshake (`d` field).
   * If omitted, derived deterministically from userId + datr cookie or generated as a random UUID v4.
   */
  deviceId?: string;
  acceptLanguage?: string;
  timeoutMs?: number;
  maxRetries?: number;
  /**
   * Optional per-instance minimum delay (ms) between consecutive HTTP requests. Default: 0 (disabled).
   */
  minRequestIntervalMs?: number;
  /**
   * Optional random jitter (ms) added on top of `minRequestIntervalMs`. Default: 0.
   */
  requestJitterMs?: number;
  autoMarkRead?: boolean;
  autoMarkDelivery?: boolean;
  updatePresence?: boolean;
  selfListen?: boolean;
  listenEvents?: boolean;
  autoReconnect?: boolean;
  keepAliveSec?: number;
  mqttRequestTimeoutMs?: number;
  /**
   * Optional interval (ms) to auto-refresh fb_dtsg & jazoest. Default: 0 (disabled; call `client.refreshDtsg()` or opt-in explicitly).
   */
  dtsgRefreshIntervalMs?: number;
  /**
   * Optional random jitter (ms) added to `dtsgRefreshIntervalMs`. Default: 0.
   */
  dtsgRefreshJitterMs?: number;
  dedupeMaxSize?: number;
  dedupeTtlMs?: number;
  pageId?: string;
  logger?: Logger;
  protocolOverrides?: ProtocolOverrides;
}

export interface ClientEventMap {
  "session:update": (appState: AppStateCookie[]) => void;
  "auth:invalid": (error: FcaError) => void;
  "connection:state": (state: ConnectionState) => void;
  message: (event: IncomingMessageEvent) => void;
  message_reply: (event: IncomingMessageEvent) => void;
  message_unsend: (event: MessageUnsendEvent) => void;
  message_reaction: (event: MessageReactionEvent) => void;
  read_receipt: (event: ReadReceiptEvent) => void;
  typ: (event: TypingEvent) => void;
  presence: (event: PresenceEvent) => void;
  event: (event: ThreadEvent) => void;
  error: (error: FcaError) => void;
}

export type ClientEventName = keyof ClientEventMap;

export type NodeCallback<T = unknown> = (err: Error | null, result?: T) => void;
