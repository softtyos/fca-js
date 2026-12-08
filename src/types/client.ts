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
  acceptLanguage?: string;
  timeoutMs?: number;
  maxRetries?: number;
  autoMarkRead?: boolean;
  autoMarkDelivery?: boolean;
  updatePresence?: boolean;
  selfListen?: boolean;
  listenEvents?: boolean;
  autoReconnect?: boolean;
  keepAliveSec?: number;
  mqttRequestTimeoutMs?: number;
  dtsgRefreshIntervalMs?: number;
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
