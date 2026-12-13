import type { Readable } from "stream";
import type { ThreadType } from "./enums";

export interface Attachment {
  type:
    | "photo"
    | "animated_image"
    | "video"
    | "audio"
    | "file"
    | "sticker"
    | "share"
    | "location"
    | "unknown";
  ID?: string;
  url?: string;
  previewUrl?: string;
  filename?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  duration?: number;
  stickerID?: string;
  packID?: string;
  title?: string;
  description?: string;
  raw?: unknown;
}

export interface UserProfile {
  id: string;
  name: string;
  firstName?: string;
  vanity?: string;
  thumbSrc?: string;
  profileUrl?: string;
  gender?: number | string;
  type?: string;
  isFriend?: boolean;
  isBirthday?: boolean;
}

export interface ThreadParticipant {
  id: string;
  name: string;
  shortName?: string;
  profileUrl?: string;
  avatarUrl?: string;
  gender?: string;
  isFriend?: boolean;
}

export interface FriendSummary {
  userId: string;
  name: string;
  avatarUrl?: string;
  profileUrl?: string;
  mutualFriendsCount?: number;
  gender?: string;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface FriendsListPage {
  friends: FriendSummary[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface ThreadSummary {
  threadID: string;
  threadType: ThreadType;
  name: string | null;
  isGroup: boolean;
  participantIDs: string[];
  participants?: ThreadParticipant[];
  unreadCount: number;
  messageCount: number;
  timestamp: string;
  snippet: string;
  snippetSender?: string;
  imageSrc?: string | null;
  thumbSrc?: string | null;
  emoji?: string | null;
  color?: string | null;
  nicknames?: Record<string, string>;
  adminIDs?: Array<{ id: string }>;
  approvalMode?: boolean;
  isArchived?: boolean;
  isSubscribed?: boolean;
  muteUntil?: number | null;
}

export interface ThreadHistoryMessage {
  type: "message" | "event";
  messageID: string;
  senderID: string;
  threadID: string;
  body: string;
  attachments: Attachment[];
  mentions: Record<string, string>;
  timestamp: string;
  isUnread?: boolean;
  reactions?: Array<{ reaction: string; userID: string }>;
}

export interface ThreadHistoryPage {
  threadID: string;
  messages: ThreadHistoryMessage[];
}

export interface MessageMention {
  tag: string;
  id: string;
  fromIndex?: number;
}

export type AttachmentUploadInput = Readable | Buffer | { stream: Readable; filename?: string; contentType?: string };

export interface SendMessagePayload {
  body?: string;
  attachment?: AttachmentUploadInput | AttachmentUploadInput[];
  sticker?: string;
  emoji?: string;
  emojiSize?: "small" | "medium" | "large";
  url?: string;
  mentions?: MessageMention[];
  location?: {
    latitude: number;
    longitude: number;
    current?: boolean;
  };
}

export interface SendMessageResult {
  threadID: string;
  messageID: string;
  timestamp: number;
}

export type PostReactionType =
  | "NONE"
  | "LIKE"
  | "LOVE"
  | "CARE"
  | "HAHA"
  | "WOW"
  | "SAD"
  | "ANGRY";

export interface SharePostOptions {
  caption?: string;
  privacy?: "EVERYONE" | "FRIENDS" | "SELF";
  targetGroupId?: string;
}

export interface FacebookGroupSummary {
  groupId: string;
  name: string;
  memberCount?: number;
  privacy?: string;
  requiresApproval?: boolean;
  hasMembershipQuestions?: boolean;
  url?: string;
  avatarUrl?: string;
}

export interface FacebookPostSummary {
  postId: string;
  feedbackId?: string;
  authorId?: string;
  authorName?: string;
  text: string;
  createdTime?: number;
  reactionCount?: number;
  commentCount?: number;
  shareCount?: number;
  permalinkUrl?: string;
}

export interface FacebookCommentSummary {
  commentId: string;
  feedbackId?: string;
  authorId: string;
  authorName: string;
  text: string;
  createdTime?: number;
  isHidden?: boolean;
}

export interface UidLiveCheckResult {
  uid: string;
  status: "live" | "checkpoint_or_die" | "unknown";
  avatarUrl?: string;
}
