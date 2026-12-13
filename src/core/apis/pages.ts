import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { CursorPage, FacebookPostSummary } from "../../types/models";
import type { SessionContext } from "../SessionContext";
import { extractFeedPostsFromGraphQL } from "./scrapers";

export function createPageApis(ctx: SessionContext) {
  async function likePage(pageId: string, like = true): Promise<unknown> {
    if (!pageId) throw new ValidationError("pageId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("PAGE_LIKE_FOLLOW"),
      variables: JSON.stringify({
        input: {
          page_id: pageId,
          actor_id: ctx.userId,
          is_like: like,
          source: "page_profile",
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function followPage(pageId: string, follow = true): Promise<unknown> {
    if (!pageId) throw new ValidationError("pageId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FOLLOW_USER"),
      variables: JSON.stringify({
        input: {
          subscribe_location: "PAGE_PROFILE",
          subscribee_id: pageId,
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
        follow,
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function inviteFriendsToLikePage(pageId: string, userIds: string[]): Promise<unknown> {
    if (!pageId) throw new ValidationError("pageId is required");
    if (!Array.isArray(userIds) || userIds.length === 0) {
      throw new ValidationError("userIds must be a non-empty array");
    }
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("PAGE_INVITE_FRIENDS"),
      variables: JSON.stringify({
        input: {
          page_id: pageId,
          invitee_ids: userIds,
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function getPageFeed(pageId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    if (!pageId) throw new ValidationError("pageId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("PAGE_FEED"),
      variables: JSON.stringify({ pageID: pageId, count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    return extractFeedPostsFromGraphQL(parsed, limit);
  }

  return {
    likePage,
    followPage,
    inviteFriendsToLikePage,
    getPageFeed,
  };
}
