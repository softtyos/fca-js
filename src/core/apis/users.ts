import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import { parseThreadSummary } from "../../protocol/parsers/threadParser";
import { parseUserProfiles } from "../../protocol/parsers/userParser";
import type { FriendSummary, UserProfile } from "../../types/models";
import { findAllByKey } from "../../utils/jsonTraversal";
import type { SessionContext } from "../SessionContext";

const USER_INFO_CHUNK_SIZE = 25;

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function isProfileComplete(profile?: UserProfile): boolean {
  return Boolean(profile && profile.name && profile.name.trim().length > 0 && profile.thumbSrc);
}

export function createUserApis(ctx: SessionContext) {
  async function lookupViaThreadInfo(targetId: string): Promise<UserProfile | undefined> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL_BATCH, {
      ...ctx.getBaseForm(),
      queries: JSON.stringify({
        o0: {
          doc_id: ctx.protocol.getDocId("GET_THREAD_INFO"),
          query_params: {
            id: targetId,
            message_limit: 0,
            load_messages: false,
            load_read_receipts: false,
          },
        },
      }),
    });

    const parsed = parseFacebookJson<{
      o0?: { data?: { message_thread?: unknown } };
    }>(res.data);

    const rawThread = parsed.o0?.data?.message_thread;
    if (!rawThread) return undefined;

    const summary = parseThreadSummary(rawThread, ctx.userId);
    const matched =
      summary.participants?.find((p) => p.id === targetId) ??
      summary.participants?.find((p) => p.id && p.id !== ctx.userId);

    if (matched && matched.name) {
      return {
        id: targetId,
        name: matched.name,
        firstName: matched.shortName,
        thumbSrc: matched.avatarUrl ?? summary.imageSrc ?? undefined,
        profileUrl: matched.profileUrl,
        gender: matched.gender,
        isFriend: matched.isFriend,
      };
    }

    if (summary.name && summary.name !== targetId) {
      return {
        id: targetId,
        name: summary.name,
        thumbSrc: summary.imageSrc ?? undefined,
      };
    }

    return undefined;
  }

  async function getUserInfo(userIds: string | string[]): Promise<Record<string, UserProfile>> {
    const ids = Array.from(new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean)));
    const merged: Record<string, UserProfile> = {};
    if (ids.length === 0) return merged;

    // 1. Safe batching (25 IDs/request) on /chat/user_info/ to avoid rate limits
    for (let i = 0; i < ids.length; i += USER_INFO_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + USER_INFO_CHUNK_SIZE);
      const form: Record<string, unknown> = { ...ctx.getBaseForm() };
      chunk.forEach((id, idx) => {
        form[`ids[${idx}]`] = id;
      });

      try {
        const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.USER_INFO, form);
        const parsed = parseFacebookJson(res.data);
        const profiles = parseUserProfiles(parsed);
        for (const [k, profile] of Object.entries(profiles)) {
          merged[String(k)] = profile;
        }
      } catch {
        // Proceed to GraphQL fallbacks if /chat/user_info/ fails for this batch
      }
    }

    // 2. Fallback for missing or incomplete profiles (Pages, strangers, E2EE, newer 615... UIDs)
    const missingIds = ids.filter((id) => !isProfileComplete(merged[id]));
    for (const missingId of missingIds) {
      // Fallback A: GraphQL USER_PROFILE_LOOKUP (messaging_actors / user / page)
      try {
        const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
          ...ctx.getBaseForm(),
          doc_id: ctx.protocol.getDocId("USER_PROFILE_LOOKUP"),
          variables: JSON.stringify({ id: missingId }),
        });
        const parsed = parseFacebookJson(res.data);
        const fallbackProfiles = parseUserProfiles(parsed);
        const found = fallbackProfiles[missingId] ?? Object.values(fallbackProfiles)[0];
        if (found && found.name) {
          merged[missingId] = {
            ...merged[missingId],
            ...found,
            id: missingId,
            thumbSrc: found.thumbSrc ?? merged[missingId]?.thumbSrc,
          };
        }
      } catch {
        // Continue to Fallback B
      }

      // Fallback B: GET_THREAD_INFO -> extract name + profile_picture.uri from all_participants
      if (!isProfileComplete(merged[missingId])) {
        try {
          const fromThread = await lookupViaThreadInfo(missingId);
          if (fromThread) {
            merged[missingId] = {
              ...merged[missingId],
              ...fromThread,
              id: missingId,
              thumbSrc: fromThread.thumbSrc ?? merged[missingId]?.thumbSrc,
            };
          }
        } catch {
          // Best-effort fallback; do not fail entire batch
        }
      }
    }

    return merged;
  }

  async function resolvePhotoUrl(photoId: string): Promise<string | null> {
    const res = await ctx.httpClient.get<string>(FB_ENDPOINTS.RESOLVE_PHOTO, {
      ...ctx.getBaseForm(),
      photo_id: photoId,
    });
    const parsed = parseFacebookJson<{ jsmods?: { require?: unknown[] } }>(res.data);
    const jsonStr = JSON.stringify(parsed);
    const match = jsonStr.match(/https:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*/i);
    return match ? match[0] : null;
  }

  async function searchUsers(query: string, limit = 20): Promise<FriendSummary[]> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("USER_SEARCH"),
      variables: JSON.stringify({
        query,
        count: limit,
      }),
    });
    const parsed = parseFacebookJson(res.data);
    const nodes = findAllByKey(parsed, "node");
    const seen = new Set<string>();
    const results: FriendSummary[] = [];

    for (const raw of nodes) {
      const n = asRecord(raw);
      const id = n.id ? String(n.id) : "";
      const name = typeof n.name === "string" ? n.name : "";
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);

      const pic = asRecord(n.profile_picture ?? n.big_image_src);
      results.push({
        userId: id,
        name,
        avatarUrl: typeof pic.uri === "string" ? pic.uri : undefined,
        profileUrl: typeof n.url === "string" ? n.url : undefined,
        gender: typeof n.gender === "string" ? n.gender : undefined,
      });
      if (results.length >= limit) break;
    }

    return results;
  }

  async function blockUser(userId: string, block: boolean): Promise<void> {
    const endpoint = block ? FB_ENDPOINTS.BLOCK_USER : FB_ENDPOINTS.UNBLOCK_USER;
    const res = await ctx.httpClient.postForm<string>(endpoint, {
      ...ctx.getBaseForm(),
      fbid: userId,
    });
    parseFacebookJson(res.data);
  }

  return {
    getUserInfo,
    resolvePhotoUrl,
    searchUsers,
    blockUser,
  };
}
