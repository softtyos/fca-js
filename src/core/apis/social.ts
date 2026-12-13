import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { PostReactionType, SharePostOptions } from "../../types/models";
import type { SessionContext } from "../SessionContext";

const REACTION_CODE_MAP: Record<PostReactionType, number> = {
  NONE: 0,
  LIKE: 1,
  LOVE: 2,
  WOW: 3,
  HAHA: 4,
  SAD: 7,
  ANGRY: 8,
  CARE: 16,
};

function toFeedbackBase64(idOrFeedbackId: string): string {
  const trimmed = idOrFeedbackId.trim();
  if (!trimmed) throw new ValidationError("feedbackId or postId is required");
  if (/^\d+$/.test(trimmed)) {
    return Buffer.from(`feedback:${trimmed}`, "utf8").toString("base64");
  }
  return trimmed;
}

export function createSocialApis(ctx: SessionContext) {
  async function followUser(userId: string, follow = true): Promise<unknown> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FOLLOW_USER"),
      variables: JSON.stringify({
        input: {
          subscribe_location: "PROFILE",
          subscribee_id: userId,
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
        follow,
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function reactToPost(
    postOrFeedbackId: string,
    reaction: PostReactionType = "LIKE"
  ): Promise<unknown> {
    const feedbackId = toFeedbackBase64(postOrFeedbackId);
    const reactionCode = REACTION_CODE_MAP[reaction] ?? 1;
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_REACT"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          feedback_id: feedbackId,
          feedback_reaction: reactionCode,
          feedback_source: "NEWS_FEED",
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function commentPost(postOrFeedbackId: string, message: string): Promise<unknown> {
    if (!message || !message.trim()) throw new ValidationError("comment message is required");
    const feedbackId = toFeedbackBase64(postOrFeedbackId);
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_COMMENT"),
      variables: JSON.stringify({
        input: {
          feedback_id: feedbackId,
          message: { text: message },
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function replyToComment(commentOrFeedbackId: string, message: string): Promise<unknown> {
    if (!message || !message.trim()) throw new ValidationError("reply message is required");
    const feedbackId = toFeedbackBase64(commentOrFeedbackId);
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("COMMENT_REPLY"),
      variables: JSON.stringify({
        input: {
          feedback_id: feedbackId,
          message: { text: message },
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function sharePost(postId: string, options: SharePostOptions = {}): Promise<unknown> {
    if (!postId || !postId.trim()) throw new ValidationError("postId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_SHARE"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          shareable_id: postId.trim(),
          message: { text: options.caption ?? "" },
          audience: options.targetGroupId
            ? { to_id: options.targetGroupId }
            : { privacy: { base_state: options.privacy ?? "EVERYONE" } },
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function createNote(text: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("NOTES_CREATE"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
          description: text,
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function deleteNote(noteId: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("NOTES_DELETE"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
          note_id: noteId,
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  return {
    followUser,
    reactToPost,
    commentPost,
    replyToComment,
    sharePost,
    createNote,
    deleteNote,
  };
}
