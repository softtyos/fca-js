import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import { parseUserProfiles } from "../../protocol/parsers/userParser";
import type { UserProfile } from "../../types/models";
import type { SessionContext } from "../SessionContext";

export function createUserApis(ctx: SessionContext) {
  async function getUserInfo(userIds: string | string[]): Promise<Record<string, UserProfile>> {
    const ids = Array.isArray(userIds) ? userIds : [userIds];
    const form: Record<string, unknown> = { ...ctx.getBaseForm() };
    ids.forEach((id, idx) => {
      form[`ids[${idx}]`] = id;
    });

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.USER_INFO, form);
    const parsed = parseFacebookJson(res.data);
    return parseUserProfiles(parsed);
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

  return {
    getUserInfo,
    resolvePhotoUrl,
  };
}
