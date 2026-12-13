import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { FriendSummary, FriendsListPage } from "../../types/models";
import { findAllByKey, findFirstByPredicate } from "../../utils/jsonTraversal";
import type { SessionContext } from "../SessionContext";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function parseFriendNodes(payload: unknown, limit?: number): FriendSummary[] {
  const edges = findAllByKey(payload, "edges");
  const candidateNodes: unknown[] = [];

  for (const edgeList of edges) {
    if (Array.isArray(edgeList)) {
      for (const edge of edgeList) {
        const node = asRecord(edge).node;
        if (node) candidateNodes.push(node);
      }
    }
  }

  // Fallback to direct `node` keys if no `edges` wrapper
  if (candidateNodes.length === 0) {
    candidateNodes.push(...findAllByKey(payload, "node"));
  }

  const seen = new Set<string>();
  const results: FriendSummary[] = [];

  for (const raw of candidateNodes) {
    const n = asRecord(raw);
    const userId = n.id ? String(n.id) : "";
    const name = typeof n.name === "string" ? n.name : "";
    if (!userId || !name || seen.has(userId)) continue;
    seen.add(userId);

    const pic = asRecord(n.profile_picture ?? n.big_image_src ?? n.image);
    const mutual = asRecord(n.mutual_friends);

    results.push({
      userId,
      name,
      avatarUrl: typeof pic.uri === "string" ? pic.uri : undefined,
      profileUrl: typeof n.url === "string" ? n.url : undefined,
      mutualFriendsCount: typeof mutual.count === "number" ? mutual.count : undefined,
      gender: typeof n.gender === "string" ? n.gender : undefined,
    });

    if (limit && results.length >= limit) break;
  }

  return results;
}

export function createFriendApis(ctx: SessionContext) {
  async function getFriendsList(limit = 50, cursor?: string): Promise<FriendsListPage> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIENDS_LIST"),
      variables: JSON.stringify({
        count: limit,
        cursor: cursor ?? null,
        id: ctx.userId,
      }),
    });

    const parsed = parseFacebookJson(res.data);
    const friends = parseFriendNodes(parsed, limit);
    const pageInfo = asRecord(
      findFirstByPredicate(parsed, (k, v) => k === "page_info" && typeof v === "object" && v !== null)
    );

    return {
      friends,
      nextCursor: typeof pageInfo.end_cursor === "string" ? pageInfo.end_cursor : undefined,
      hasMore: Boolean(pageInfo.has_next_page),
    };
  }

  async function getFriendRequests(limit = 20): Promise<FriendSummary[]> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_REQUESTS_LIST"),
      variables: JSON.stringify({ count: limit }),
    });
    const parsed = parseFacebookJson(res.data);
    return parseFriendNodes(parsed, limit);
  }

  async function getFriendSuggestions(limit = 20): Promise<FriendSummary[]> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_SUGGESTIONS"),
      variables: JSON.stringify({ count: limit }),
    });
    const parsed = parseFacebookJson(res.data);
    return parseFriendNodes(parsed, limit);
  }

  async function sendFriendRequest(userId: string): Promise<void> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_SEND_REQUEST"),
      variables: JSON.stringify({
        input: {
          friend_requestee_ids: [userId],
          source: "profile_button",
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    parseFacebookJson(res.data);
  }

  async function acceptFriendRequest(userId: string): Promise<void> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_REQUEST_ACCEPT"),
      variables: JSON.stringify({
        input: {
          friend_requester_id: userId,
          source: "friends_tab",
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    parseFacebookJson(res.data);
  }

  async function deleteFriendRequest(userId: string): Promise<void> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_REQUEST_DELETE"),
      variables: JSON.stringify({
        input: {
          friend_requester_id: userId,
          source: "friends_tab",
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    parseFacebookJson(res.data);
  }

  async function unfriend(userId: string): Promise<void> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_UNFRIEND"),
      variables: JSON.stringify({
        input: {
          unfriended_user_id: userId,
          source: "bd_profile_button",
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    parseFacebookJson(res.data);
  }

  async function getSentFriendRequests(limit = 50, cursor?: string): Promise<FriendsListPage> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_SENT_REQUESTS_LIST"),
      variables: JSON.stringify({
        count: limit,
        cursor: cursor ?? null,
      }),
    });

    const parsed = parseFacebookJson(res.data);
    const friends = parseFriendNodes(parsed, limit);
    const pageInfo = asRecord(
      findFirstByPredicate(parsed, (k, v) => k === "page_info" && typeof v === "object" && v !== null)
    );

    return {
      friends,
      nextCursor: typeof pageInfo.end_cursor === "string" ? pageInfo.end_cursor : undefined,
      hasMore: Boolean(pageInfo.has_next_page),
    };
  }

  async function cancelSentFriendRequest(userId: string): Promise<void> {
    if (!userId) throw new ValidationError("userId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FRIEND_CANCEL_SENT_REQUEST"),
      variables: JSON.stringify({
        input: {
          cancelled_friend_requestee_id: userId,
          source: "outgoing_requests",
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    parseFacebookJson(res.data);
  }

  return {
    getFriendsList,
    getFriendRequests,
    getSentFriendRequests,
    getFriendSuggestions,
    sendFriendRequest,
    cancelSentFriendRequest,
    acceptFriendRequest,
    deleteFriendRequest,
    unfriend,
  };
}
