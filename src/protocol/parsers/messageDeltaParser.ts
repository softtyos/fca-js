import type {
  FcaEvent,
  IncomingMessageEvent,
  MessageReactionEvent,
  MessageUnsendEvent,
  ReadReceiptEvent,
  ThreadEvent,
} from "../../types/events";
import { parseAttachments } from "./attachmentParser";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function formatId(id: unknown): string {
  if (id === undefined || id === null) return "";
  return String(id).replace(/(fb)?id[:.]/, "");
}

function extractThreadId(threadKey: Record<string, unknown>): string {
  return formatId(threadKey.threadFbId ?? threadKey.otherUserFbId ?? "");
}

function extractSenderMeta(
  delta: Record<string, unknown>,
  meta: Record<string, unknown>
): { senderName?: string; senderAvatar?: string } {
  const actor = asRecord(delta.actor ?? meta.actor ?? delta.sender ?? meta.sender);
  const nameCandidates = [
    meta.actorName,
    delta.senderName,
    actor.name,
    actor.short_name,
  ];
  const avatarCandidates = [
    meta.actorAvatar,
    delta.senderAvatar,
    asRecord(actor.profile_picture).uri,
    asRecord(actor.big_image_src).uri,
    actor.avatar,
    actor.thumbSrc,
  ];

  const senderName = nameCandidates.find(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );
  const senderAvatar = avatarCandidates.find(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );

  return { senderName, senderAvatar };
}

function parseMentions(data: Record<string, unknown>, body: string): Record<string, string> {
  const mentions: Record<string, string> = {};
  const rawPrng = data.prng;
  if (typeof rawPrng !== "string") return mentions;
  try {
    const parsed = JSON.parse(rawPrng);
    if (Array.isArray(parsed)) {
      for (const m of parsed) {
        const rec = asRecord(m);
        const id = formatId(rec.i);
        const offset = Number(rec.o ?? 0);
        const len = Number(rec.l ?? 0);
        if (id && len > 0) {
          mentions[id] = body.substring(offset, offset + len);
        }
      }
    }
  } catch {
    // Ignore malformed prng
  }
  return mentions;
}

/**
 * Parses a single Facebook MQTT `/t_ms` delta object into a strongly-typed FcaEvent.
 * Returns null if the delta class is unsupported or irrelevant.
 */
export function parseMessageDelta(delta: unknown): FcaEvent | null {
  const d = asRecord(delta);
  const deltaClass = String(d.class ?? "");

  // 1. NewMessage
  if (deltaClass === "NewMessage") {
    const meta = asRecord(d.messageMetadata);
    const threadKey = asRecord(meta.threadKey);
    const body = typeof d.body === "string" ? d.body : "";
    const data = asRecord(d.data);
    const threadID = extractThreadId(threadKey);
    const senderID = formatId(meta.actorFbId);
    const messageID = String(meta.messageId ?? "");
    const { senderName, senderAvatar } = extractSenderMeta(d, meta);

    const event: IncomingMessageEvent = {
      type: "message",
      senderID,
      ...(senderName ? { senderName } : {}),
      ...(senderAvatar ? { senderAvatar } : {}),
      threadID,
      messageID,
      offlineThreadingId: meta.offlineThreadingId ? String(meta.offlineThreadingId) : undefined,
      body,
      attachments: parseAttachments(d.attachments),
      mentions: parseMentions(data, body),
      timestamp: String(meta.timestamp ?? Date.now()),
      isGroup: Boolean(threadKey.threadFbId),
    };
    return event;
  }

  // 2. ClientPayload (reactions, unsend, message replies)
  if (deltaClass === "ClientPayload" && Array.isArray(d.payload)) {
    try {
      const text = Buffer.from(d.payload as number[]).toString("utf8");
      const parsed = asRecord(JSON.parse(text));
      const deltas = Array.isArray(parsed.deltas) ? parsed.deltas : [];
      for (const sub of deltas) {
        const subRec = asRecord(sub);

        if (subRec.deltaMessageReaction) {
          const rx = asRecord(subRec.deltaMessageReaction);
          const tk = asRecord(rx.threadKey);
          const reactionEvent: MessageReactionEvent = {
            type: "message_reaction",
            threadID: extractThreadId(tk),
            messageID: String(rx.messageId ?? ""),
            reaction: String(rx.reaction ?? ""),
            senderID: formatId(rx.senderId),
            userID: formatId(rx.userId),
            timestamp: String(Date.now()),
          };
          return reactionEvent;
        }

        if (subRec.deltaRecallMessageData) {
          const recall = asRecord(subRec.deltaRecallMessageData);
          const tk = asRecord(recall.threadKey);
          const unsendEvent: MessageUnsendEvent = {
            type: "message_unsend",
            threadID: extractThreadId(tk),
            senderID: formatId(recall.senderID),
            messageID: String(recall.messageID ?? ""),
            deletionTimestamp: String(recall.deletionTimestamp ?? Date.now()),
          };
          return unsendEvent;
        }

        if (subRec.deltaMessageReply) {
          const reply = asRecord(subRec.deltaMessageReply);
          const msg = asRecord(reply.message);
          const meta = asRecord(msg.messageMetadata);
          const tk = asRecord(meta.threadKey);
          const body = typeof msg.body === "string" ? msg.body : "";
          const replied = asRecord(reply.repliedToMessage);
          const repliedMeta = asRecord(replied.messageMetadata);
          const { senderName, senderAvatar } = extractSenderMeta(msg, meta);

          const replyEvent: IncomingMessageEvent = {
            type: "message_reply",
            senderID: formatId(meta.actorFbId),
            ...(senderName ? { senderName } : {}),
            ...(senderAvatar ? { senderAvatar } : {}),
            threadID: extractThreadId(tk),
            messageID: String(meta.messageId ?? ""),
            offlineThreadingId: meta.offlineThreadingId ? String(meta.offlineThreadingId) : undefined,
            body,
            attachments: parseAttachments(msg.attachments),
            mentions: parseMentions(asRecord(msg.data), body),
            timestamp: String(meta.timestamp ?? Date.now()),
            isGroup: Boolean(tk.threadFbId),
            messageReply: repliedMeta.messageId
              ? {
                  messageID: String(repliedMeta.messageId),
                  senderID: formatId(repliedMeta.actorFbId),
                  body: typeof replied.body === "string" ? replied.body : "",
                  attachments: parseAttachments(replied.attachments),
                  timestamp: repliedMeta.timestamp ? String(repliedMeta.timestamp) : undefined,
                }
              : undefined,
          };
          return replyEvent;
        }
      }
    } catch {
      return null;
    }
  }

  // 3. ReadReceipt
  if (deltaClass === "ReadReceipt") {
    const tk = asRecord(d.threadKey);
    const readEvent: ReadReceiptEvent = {
      type: "read_receipt",
      reader: formatId(d.actorFbId ?? tk.otherUserFbId),
      time: String(d.actionTimestampMs ?? Date.now()),
      threadID: extractThreadId(tk),
    };
    return readEvent;
  }

  // 4. Thread events (ThreadName, ParticipantsAddedToGroupThread, ParticipantLeftGroupThread, AdminTextMessage)
  if (
    deltaClass === "ThreadName" ||
    deltaClass === "ParticipantsAddedToGroupThread" ||
    deltaClass === "ParticipantLeftGroupThread" ||
    deltaClass === "AdminTextMessage"
  ) {
    const meta = asRecord(d.messageMetadata);
    const tk = asRecord(meta.threadKey);
    const threadEvent: ThreadEvent = {
      type: "event",
      threadID: extractThreadId(tk),
      logMessageType: deltaClass,
      logMessageData: d,
      logMessageBody: String(meta.adminText ?? d.name ?? ""),
      author: formatId(meta.actorFbId),
      timestamp: meta.timestamp ? String(meta.timestamp) : undefined,
    };
    return threadEvent;
  }

  return null;
}
