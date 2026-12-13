import type { UserProfile } from "../../types/models";
import { findAllByKey } from "../../utils/jsonTraversal";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function extractThumbSrc(u: Record<string, unknown>): string | undefined {
  const candidates = [
    u.thumbSrc,
    asRecord(u.big_image_src).uri,
    asRecord(u.profile_picture).uri,
    asRecord(u.image).uri,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c;
  }
  return undefined;
}

/**
 * Parses Facebook `/chat/user_info/` or GraphQL user/page/messaging_actor payloads into normalized UserProfile records.
 */
export function parseUserProfiles(payload: unknown): Record<string, UserProfile> {
  const result: Record<string, UserProfile> = {};
  const root = asRecord(payload);
  const profiles = asRecord(asRecord(root.payload).profiles ?? root.profiles ?? root);

  for (const [uid, raw] of Object.entries(profiles)) {
    const u = asRecord(raw);
    if (!u.name && !u.firstName && !u.vanity) continue;
    result[String(uid)] = {
      id: String(u.id ?? uid),
      name: String(u.name ?? ""),
      firstName: typeof u.firstName === "string" ? u.firstName : undefined,
      vanity: typeof u.vanity === "string" ? u.vanity : undefined,
      thumbSrc: extractThumbSrc(u),
      profileUrl: typeof u.uri === "string" ? u.uri : typeof u.url === "string" ? u.url : undefined,
      gender: typeof u.gender === "number" || typeof u.gender === "string" ? u.gender : undefined,
      type: typeof u.type === "string" ? u.type : undefined,
      isFriend: typeof u.is_friend === "boolean" ? u.is_friend : undefined,
      isBirthday: typeof u.is_birthday === "boolean" ? u.is_birthday : undefined,
    };
  }

  // Fallback: deep traversal for nested GraphQL messaging_actor / user / page nodes
  if (Object.keys(result).length === 0) {
    const actors = [
      ...findAllByKey(payload, "messaging_actor"),
      ...findAllByKey(payload, "user"),
      ...findAllByKey(payload, "page"),
      ...findAllByKey(payload, "node"),
    ];
    for (const a of actors) {
      const u = asRecord(a);
      const id = u.id ? String(u.id) : "";
      if (!id || typeof u.name !== "string" || !u.name.trim()) continue;
      if (result[id] && result[id].thumbSrc) continue;
      result[id] = {
        id,
        name: u.name.trim(),
        firstName: typeof u.short_name === "string" ? u.short_name : undefined,
        profileUrl: typeof u.url === "string" ? u.url : undefined,
        thumbSrc: extractThumbSrc(u),
        gender: typeof u.gender === "string" ? u.gender : undefined,
        isFriend: typeof u.is_viewer_friend === "boolean" ? u.is_viewer_friend : undefined,
      };
    }
  }

  return result;
}
