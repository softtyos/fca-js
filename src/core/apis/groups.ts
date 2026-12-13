import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { CursorPage, FacebookGroupSummary, FacebookPostSummary } from "../../types/models";
import { findAllByKey, findFirstByPredicate } from "../../utils/jsonTraversal";
import type { SessionContext } from "../SessionContext";
import { extractFeedPostsFromGraphQL } from "./scrapers";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function extractGroups(payload: unknown, limit?: number): FacebookGroupSummary[] {
  const candidates = [
    ...findAllByKey(payload, "node"),
    ...findAllByKey(payload, "group"),
  ];
  const seen = new Set<string>();
  const groups: FacebookGroupSummary[] = [];

  for (const raw of candidates) {
    const n = asRecord(raw);
    const typename = typeof n.__typename === "string" ? n.__typename : "";
    const groupId = n.id ? String(n.id) : "";
    const name = typeof n.name === "string" ? n.name : "";
    if (!groupId || !name || seen.has(groupId)) continue;
    if (typename && typename !== "Group" && !n.group_member_profiles && !n.visibility) {
      continue;
    }
    seen.add(groupId);

    const membersObj = asRecord(n.group_member_profiles ?? n.member_count ?? n.members);
    const memberCount =
      typeof membersObj.count === "number"
        ? membersObj.count
        : typeof n.member_count === "number"
          ? n.member_count
          : undefined;
    const pic = asRecord(n.profile_picture ?? n.cover_photo);
    const questions = findAllByKey(n, "membership_questions");

    groups.push({
      groupId,
      name,
      memberCount,
      privacy: typeof n.visibility === "string" ? n.visibility : typeof n.privacy === "string" ? n.privacy : undefined,
      requiresApproval: Boolean(n.can_viewer_join_without_approval === false || n.requires_admin_approval),
      hasMembershipQuestions: questions.some((q) => Array.isArray(q) && q.length > 0),
      url: typeof n.url === "string" ? n.url : `https://www.facebook.com/groups/${groupId}`,
      avatarUrl: typeof pic.uri === "string" ? pic.uri : undefined,
    });

    if (limit && groups.length >= limit) break;
  }

  return groups;
}

export function createGroupApis(ctx: SessionContext) {
  async function getJoinedGroups(limit = 50, cursor?: string): Promise<CursorPage<FacebookGroupSummary>> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUPS_JOINED_LIST"),
      variables: JSON.stringify({ count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    const pageInfo = asRecord(
      findFirstByPredicate(parsed, (k, v) => k === "page_info" && typeof v === "object" && v !== null)
    );
    return {
      items: extractGroups(parsed, limit),
      nextCursor: typeof pageInfo.end_cursor === "string" ? pageInfo.end_cursor : undefined,
      hasMore: Boolean(pageInfo.has_next_page),
    };
  }

  async function searchGroups(keyword: string, limit = 25, cursor?: string): Promise<CursorPage<FacebookGroupSummary>> {
    if (!keyword || !keyword.trim()) throw new ValidationError("keyword is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_SEARCH"),
      variables: JSON.stringify({ query: keyword.trim(), count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    const pageInfo = asRecord(
      findFirstByPredicate(parsed, (k, v) => k === "page_info" && typeof v === "object" && v !== null)
    );
    return {
      items: extractGroups(parsed, limit),
      nextCursor: typeof pageInfo.end_cursor === "string" ? pageInfo.end_cursor : undefined,
      hasMore: Boolean(pageInfo.has_next_page),
    };
  }

  async function getGroupInfo(groupId: string): Promise<FacebookGroupSummary | null> {
    if (!groupId) throw new ValidationError("groupId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_INFO"),
      variables: JSON.stringify({ groupID: groupId }),
    });
    const parsed = parseFacebookJson(res.data);
    return extractGroups(parsed, 1)[0] ?? null;
  }

  async function joinGroup(groupId: string, answers?: Array<{ questionId: string; answer: string }>): Promise<unknown> {
    if (!groupId) throw new ValidationError("groupId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_JOIN"),
      variables: JSON.stringify({
        input: {
          group_id: groupId,
          actor_id: ctx.userId,
          source: "group_mall",
          questionnaire_answers: answers ?? [],
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function leaveGroup(groupId: string): Promise<unknown> {
    if (!groupId) throw new ValidationError("groupId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_LEAVE"),
      variables: JSON.stringify({
        input: {
          group_id: groupId,
          actor_id: ctx.userId,
          readd_policy: "ALLOW_READD",
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function inviteFriendsToGroup(groupId: string, userIds: string[]): Promise<unknown> {
    if (!groupId) throw new ValidationError("groupId is required");
    if (!Array.isArray(userIds) || userIds.length === 0) {
      throw new ValidationError("userIds must be a non-empty array");
    }
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_INVITE_MEMBERS"),
      variables: JSON.stringify({
        input: {
          group_id: groupId,
          invitee_ids: userIds,
          actor_id: ctx.userId,
          source: "group_mall",
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function getGroupFeed(groupId: string, limit = 15, cursor?: string): Promise<CursorPage<FacebookPostSummary>> {
    if (!groupId) throw new ValidationError("groupId is required");
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("GROUP_FEED"),
      variables: JSON.stringify({ groupID: groupId, count: limit, cursor: cursor ?? null }),
    });
    const parsed = parseFacebookJson(res.data);
    return extractFeedPostsFromGraphQL(parsed, limit);
  }

  return {
    getJoinedGroups,
    searchGroups,
    getGroupInfo,
    joinGroup,
    leaveGroup,
    inviteFriendsToGroup,
    getGroupFeed,
  };
}
