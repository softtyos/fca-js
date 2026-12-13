import type { Attachment } from "./models";

export interface IncomingMessageEvent {
  type: "message" | "message_reply";
  senderID: string;
  senderName?: string;
  senderAvatar?: string;
  threadID: string;
  messageID: string;
  offlineThreadingId?: string;
  body: string;
  attachments: Attachment[];
  mentions: Record<string, string>;
  timestamp: string;
  isGroup: boolean;
  messageReply?: {
    messageID: string;
    senderID: string;
    body: string;
    attachments: Attachment[];
    timestamp?: string;
  };
  participantIDs?: string[];
}

export interface MessageUnsendEvent {
  type: "message_unsend";
  threadID: string;
  senderID: string;
  messageID: string;
  deletionTimestamp: string;
}

export interface MessageReactionEvent {
  type: "message_reaction";
  threadID: string;
  messageID: string;
  reaction: string;
  senderID: string;
  userID: string;
  timestamp: string;
}

export interface ReadReceiptEvent {
  type: "read_receipt";
  reader: string;
  time: string;
  threadID: string;
}

export interface TypingEvent {
  type: "typ";
  isTyping: boolean;
  from: string;
  threadID: string;
  fromMobile?: boolean;
}

export interface PresenceEvent {
  type: "presence";
  userID: string;
  timestamp: number;
  statuses: number;
}

export interface ThreadEvent {
  type: "event";
  threadID: string;
  logMessageType: string;
  logMessageData: Record<string, unknown>;
  logMessageBody: string;
  author: string;
  timestamp?: string;
}

export type FcaEvent =
  | IncomingMessageEvent
  | MessageUnsendEvent
  | MessageReactionEvent
  | ReadReceiptEvent
  | TypingEvent
  | PresenceEvent
  | ThreadEvent;
