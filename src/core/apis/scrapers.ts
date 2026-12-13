import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type {
  CursorPage,
  FacebookCommentSummary,
  FacebookPostSummary,
  FriendSummary,
} from "../../types/models";
import { findAllByKey, findFirstByPredicate } from "../../utils/jsonTraversal";
import type { SessionContext } from "../SessionContext";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function readPageInfo(payload: unknown): { nextCursor?: string; hasMore: boolean } {
  const pageInfo = asRecord(
    findFirstByPredicate(payload, (k, v) => k === "page_info" && typeof v === "object" && v !== null)
  );
  return {
    nextCursor: typeof pageInfo.end_cursor === "string" ? pageInfo.end_cursor : undefined,
    hasMore: Boolean(pageInfo.has_next_page),
  };
}

export function extractFeedPostsFromGraphQL(
  payload: unknown,
  limit?: number
): CursorPage<FacebookPostSummary> {
  const nodes = [...findAllByKey(payload, "node"), ...findAllByKey(payload, "story")];
  const seen = new Set<string>();
  const items: FacebookPostSummary[] = [];

  for (const raw of nodes) {
    const n = asRecord(raw);
    const postId = n.post_id ? String(n.post_id) : n.id ? String(n.id) : "";
    const feedback = asRecord(n.feedback);
    const msg = asRecord(n.message ?? asRecord(n.comet_sections).message);
    const text = typeof msg.text === "string" ? msg.text : "";
    const feedbackId = typeof feedback.id === "string" ? feedback.id : undefined;

    if (!postId || seen.has(postId) || (!feedbackId && !text && !n.creation_time)) continue;
    seen.add(postId);

    const actors = Array.isArray(n.actors) ? n.actors : [];
    const firstActor = asRecord(actors[0]);

    items.push({
      postId,
      feedbackId,
      authorId: firstActor.id ? String(firstActor.id) : undefined,
      authorName: typeof firstActor.name === "string" ? firstActor.name : undefined,
      text,
      createdTime: typeof n.creation_time === "number" ? n.creation_time : undefined,
      reactionCount: typeof asRecord(feedback.reaction_count).count === "number"
        ? (asRecord(feedback.reaction_count).count as number)
        : undefined,
      commentCount: typeof asRecord(feedback.comment_count ?? feedback.total_comment_count).count === "number"
        ? (asRecord(feedback.comment_count ?? feedback.total_comment_count).count as number)
        : undefined,
      permalinkUrl: typeof n.url === "string" ? n.url : typeof n.wwwURL === "string" ? n.wwwURL : undefined,
    });

    if (limit && items.length >= limit) break;
  }

  return { items, ...readPageInfo(payload) };
}

function extractUserActors(payload: unknown, limit?: number): FriendSummary[] {
  const candidates = [
    ...findAllByKey(payload, "node"),
    ...findAllByKey(payload, "user"),
  ];
  const seen = new Set<string>();
  const items: FriendSummary[] = [];

  for (const raw of candidates) {
    const n = asRecord(raw);
    const actor = n.id && n.name ? n : asRecord(n.node ?? n.user);
    const userId = actor.id ? String(actor.id) : "";
    const name = typeof actor.name === "string" ? actor.name : "";
    if (!userId || !name || seen.has(userId)) continue;
    seen.add(userId);

    const pic = asRecord(actor.profile_picture ?? actor.big_image_src);
    items.push({
      userId,
      name,
      avatarUrl: typeof pic.uri === "string" ? pic.uri : undefined,
      profileUrl: typeof actor.url === "string" ? actor.url : undefined,
      gender: typeof actor.gender === "string" ? actor.gender : undefined,
    });
    if (limit && items.length >= limit) break;
  }

  return items;
}

export function createScraperApis(ctx: SessionContext) {
  async function getProfileFeed(userId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("PROFILE_FEED"),
      variables: JSON.stringify({ userID: userId, count: limit, cursor: cursor ?? null }),
    });
    return extractFeedPostsFromGraphQL(parseFacebookJson(res.data), limit);
  }

  async function getPostReactors(postOrFeedbackId: string, limit = 50, cursor?: string): Promise<CursorPage<FriendSummary>> {
    if (!postOrFeedbackId) throw new ValidationError("postOrFeedbackId is required");
    const feedbackId = /^\d+$/.test(postOrFeedbackId)
      ? Buffer.from(`feedback:${postOrFeedbackId}`, "utf8").toString("base64")
      : postOrFeedbackId;
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_REACTORS"),
      variables: JSON.stringify({ feedbackTargetID: feedbackId, count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    return { items: extractUserActors(parsed, limit), ...readPageInfo(parsed) };
  }

  async function getPostComments(
    postOrFeedbackId: string,
    limit = 50,
    cursor?: string,
    includeHidden = true
  ): Promise<CursorPage<FacebookCommentSummary>> {
    if (!postOrFeedbackId) throw new ValidationError("postOrFeedbackId is required");
    const feedbackId = /^\d+$/.test(postOrFeedbackId)
      ? Buffer.from(`feedback:${postOrFeedbackId}`, "utf8").toString("base64")
      : postOrFeedbackId;
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_COMMENTS"),
      variables: JSON.stringify({
        feedbackTargetID: feedbackId,
        count: limit,
        cursor: cursor ?? null,
        intentToken: includeHidden ? "RANKED_UNFILTERED_CHRONOLOGICAL_REPLIES_INTENT_V1" : null,
      }),
    });
    const parsed = parseFacebookJson(res.data);
    const nodes = findAllByKey(parsed, "node");
    const seen = new Set<string>();
    const items: FacebookCommentSummary[] = [];

    for (const raw of nodes) {
      const n = asRecord(raw);
      const author = asRecord(n.author);
      const body = asRecord(n.body);
      const commentId = n.legacy_fbid ? String(n.legacy_fbid) : n.id ? String(n.id) : "";
      const authorId = author.id ? String(author.id) : "";
      if (!commentId || !authorId || seen.has(commentId)) continue;
      seen.add(commentId);

      items.push({
        commentId,
        feedbackId: typeof asRecord(n.feedback).id === "string" ? String(asRecord(n.feedback).id) : undefined,
        authorId,
        authorName: typeof author.name === "string" ? author.name : "",
        text: typeof body.text === "string" ? body.text : "",
        createdTime: typeof n.created_time === "number" ? n.created_time : undefined,
        isHidden: Boolean(n.is_hidden_by_viewer || n.visibility === "HIDDEN"),
      });
      if (items.length >= limit) break;
    }

    return { items, ...readPageInfo(parsed) };
  }

  async function getGroupMembers(groupId: string, limit = 50, cursor?: string): Promise<CursorPage<FriendSummary>> {
    if (!groupId) throw new ValidationError("groupId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_MEMBERS_LIST"),
      variables: JSON.stringify({ groupID: groupId, count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    return { items: extractUserActors(parsed, limit), ...readPageInfo(parsed) };
  }

  return {
    getProfileFeed,
    getPostReactors,
    getPostComments,
    getGroupMembers,
  };
}
