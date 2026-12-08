import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import { parseUserProfiles } from "../../protocol/parsers/userParser";
import type { FriendSummary, UserProfile } from "../../types/models";
import { findAllByKey } from "../../utils/jsonTraversal";
import type { SessionContext } from "../SessionContext";

const USER_INFO_CHUNK_SIZE = 10;

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

export function createUserApis(ctx: SessionContext) {
  async function getUserInfo(userIds: string | string[]): Promise<Record<string, UserProfile>> {
    const ids = Array.from(new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean)));
    const merged: Record<string, UserProfile> = {};
    if (ids.length === 0) return merged;

    // 1. Chunk into batches of max 10 IDs to avoid payload limits
    for (let i = 0; i < ids.length; i += USER_INFO_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + USER_INFO_CHUNK_SIZE);
      const form: Record<string, unknown> = { ...ctx.getBaseForm() };
      chunk.forEach((id, idx) => {
        form[`ids[${idx}]`] = id;
      });

      const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.USER_INFO, form);
      const parsed = parseFacebookJson(res.data);
      const profiles = parseUserProfiles(parsed);
      for (const [k, profile] of Object.entries(profiles)) {
        merged[String(k)] = profile;
      }
    }

    // 2. Fallback to GraphQL lookup for any missing UIDs (e.g. newer 615... UIDs)
    const missingIds = ids.filter((id) => !merged[id]);
    for (const missingId of missingIds) {
      try {
        const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
          ...ctx.getBaseForm(),
          doc_id: ctx.protocol.getDocId("USER_PROFILE_LOOKUP"),
          variables: JSON.stringify({ id: missingId }),
        });
        const parsed = parseFacebookJson(res.data);
        const fallbackProfiles = parseUserProfiles(parsed);
        if (fallbackProfiles[missingId]) {
          merged[missingId] = fallbackProfiles[missingId];
        } else {
          const first = Object.values(fallbackProfiles)[0];
          if (first) {
            merged[missingId] = { ...first, id: missingId };
          }
        }
      } catch {
        // Best-effort fallback; do not fail entire batch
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
