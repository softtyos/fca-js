import { ThreadType } from "../../types/enums";
import type {
  ThreadHistoryMessage,
  ThreadHistoryPage,
  ThreadParticipant,
  ThreadSummary,
} from "../../types/models";
import { parseAttachments } from "./attachmentParser";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function extractAvatarUri(actor: Record<string, unknown>): string | undefined {
  const candidates = [
    asRecord(actor.big_image_src).uri,
    asRecord(actor.profile_picture).uri,
    asRecord(actor.image).uri,
    actor.thumbSrc,
    actor.avatarUrl,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c;
    }
  }
  return undefined;
}

export function parseThreadSummary(raw: unknown, selfUserId?: string): ThreadSummary {
  const t = asRecord(raw);
  const threadKey = asRecord(t.thread_key);
  const threadID = String(
    threadKey.thread_fbid ?? threadKey.other_user_id ?? t.thread_id ?? t.id ?? ""
  );
  const isGroup = Boolean(threadKey.thread_fbid) || t.thread_type === "GROUP";

  const allParticipants = asRecord(t.all_participants);
  const rawParticipantNodes: unknown[] = Array.isArray(allParticipants.nodes)
    ? allParticipants.nodes
    : Array.isArray(allParticipants.edges)
      ? allParticipants.edges.map((e) => asRecord(e).node ?? e)
      : [];
  const participantIDs: string[] = [];
  const participants: ThreadParticipant[] = rawParticipantNodes.map((n) => {
    const nodeRec = asRecord(n);
    const actor = nodeRec.messaging_actor ? asRecord(nodeRec.messaging_actor) : nodeRec;
    const id = String(actor.id ?? "");
    if (id) participantIDs.push(id);
    return {
      id,
      name: typeof actor.name === "string" ? actor.name : "",
      shortName: typeof actor.short_name === "string" ? actor.short_name : undefined,
      profileUrl: typeof actor.url === "string" ? actor.url : undefined,
      avatarUrl: extractAvatarUri(actor),
      gender: typeof actor.gender === "string" ? actor.gender : undefined,
      isFriend: typeof actor.is_viewer_friend === "boolean" ? actor.is_viewer_friend : undefined,
    };
  });

  const lastMessage = asRecord(t.last_message);
  const lastNodes = Array.isArray(lastMessage.nodes) ? lastMessage.nodes : [];
  const latest = asRecord(lastNodes[0]);
  const customization = asRecord(t.customization_info);

  const nicknames: Record<string, string> = {};
  if (Array.isArray(customization.participant_customizations)) {
    for (const pc of customization.participant_customizations) {
      const rec = asRecord(pc);
      if (rec.participant_id && rec.nickname) {
        nicknames[String(rec.participant_id)] = String(rec.nickname);
      }
    }
  }

  let resolvedName: string | null =
    typeof t.name === "string" && t.name.trim().length > 0 ? t.name.trim() : null;
  let resolvedImageSrc: string | null =
    typeof asRecord(t.image).uri === "string" ? String(asRecord(t.image).uri) : null;

  // For 1:1 DMs and E2EE 1:1 threads (where thread.name is null/empty or equals threadID),
  // resolve name and avatar from all_participants (filtering out selfUserId) or nicknames.
  const isOneToOneLike = !isGroup || (participants.length > 0 && participants.length <= 2 && !resolvedName);
  if (isOneToOneLike && participants.length > 0) {
    const other =
      (selfUserId ? participants.find((p) => p.id && p.id !== selfUserId) : undefined) ??
      participants.find((p) => p.id === threadID) ??
      participants[0];

    if (other) {
      if (!resolvedName || resolvedName === threadID) {
        resolvedName = other.name || nicknames[other.id] || resolvedName;
      }
      if (!resolvedImageSrc && other.avatarUrl) {
        resolvedImageSrc = other.avatarUrl;
      }
    }
  }

  // Final fallback for 1:1 nickname if participants were missing
  if (!resolvedName && threadID && nicknames[threadID]) {
    resolvedName = nicknames[threadID];
  }

  return {
    threadID,
    threadType: isGroup ? ThreadType.Group : ThreadType.User,
    name: resolvedName,
    isGroup,
    participantIDs,
    participants,
    unreadCount: Number(t.unread_count ?? 0),
    messageCount: Number(t.messages_count ?? 0),
    timestamp: String(t.updated_time_precise ?? Date.now()),
    snippet: typeof latest.snippet === "string" ? latest.snippet : "",
    snippetSender: latest.message_sender
      ? String(asRecord(asRecord(latest.message_sender).messaging_actor).id ?? "")
      : undefined,
    imageSrc: resolvedImageSrc,
    thumbSrc: resolvedImageSrc,
    emoji: typeof customization.emoji === "string" ? customization.emoji : null,
    color: typeof customization.outgoing_bubble_color === "string" ? customization.outgoing_bubble_color : null,
    nicknames,
    adminIDs: Array.isArray(t.thread_admins)
      ? t.thread_admins.map((a) => ({ id: String(asRecord(a).id ?? "") }))
      : undefined,
    approvalMode: Boolean(t.approval_mode),
    isArchived: Boolean(t.has_viewer_archived),
    isSubscribed: Boolean(t.is_viewer_subscribed ?? true),
    muteUntil: typeof t.mute_until === "number" ? t.mute_until : null,
  };
}

export function parseThreadHistory(threadID: string, rawMessages: unknown): ThreadHistoryPage {
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const messages: ThreadHistoryMessage[] = list.map((item) => {
    const m = asRecord(item);
    const body = typeof asRecord(m.message).text === "string" ? String(asRecord(m.message).text) : "";
    const sender = asRecord(m.message_sender);
    const reactions = Array.isArray(m.message_reactions)
      ? m.message_reactions.map((r) => {
          const rr = asRecord(r);
          return {
            reaction: String(rr.reaction ?? ""),
            userID: String(asRecord(rr.user).id ?? ""),
          };
        })
      : undefined;

    return {
      type: m.__typename === "UserMessage" ? "message" : "event",
      messageID: String(m.message_id ?? ""),
      senderID: String(sender.id ?? ""),
      threadID,
      body,
      attachments: parseAttachments(m.blob_attachments ?? (m.extensible_attachment ? [m.extensible_attachment] : [])),
      mentions: {},
      timestamp: String(m.timestamp_precise ?? Date.now()),
      isUnread: Boolean(m.unread),
      reactions,
    };
  });

  return { threadID, messages };
}
