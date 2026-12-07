import type { UserProfile } from "../../types/models";
import { findAllByKey } from "../../utils/jsonTraversal";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

/**
 * Parses Facebook `/chat/user_info/` or GraphQL user profile payloads into normalized UserProfile records.
 */
export function parseUserProfiles(payload: unknown): Record<string, UserProfile> {
  const result: Record<string, UserProfile> = {};
  const root = asRecord(payload);
  const profiles = asRecord(asRecord(root.payload).profiles ?? root.profiles ?? root);

  for (const [uid, raw] of Object.entries(profiles)) {
    const u = asRecord(raw);
    if (!u.name && !u.firstName && !u.vanity) continue;
    result[uid] = {
      id: String(u.id ?? uid),
      name: String(u.name ?? ""),
      firstName: typeof u.firstName === "string" ? u.firstName : undefined,
      vanity: typeof u.vanity === "string" ? u.vanity : undefined,
      thumbSrc: typeof u.thumbSrc === "string" ? u.thumbSrc : undefined,
      profileUrl: typeof u.uri === "string" ? u.uri : undefined,
      gender: typeof u.gender === "number" || typeof u.gender === "string" ? u.gender : undefined,
      type: typeof u.type === "string" ? u.type : undefined,
      isFriend: typeof u.is_friend === "boolean" ? u.is_friend : undefined,
      isBirthday: typeof u.is_birthday === "boolean" ? u.is_birthday : undefined,
    };
  }

  // Fallback: deep traversal for nested GraphQL user nodes if top-level profiles empty
  if (Object.keys(result).length === 0) {
    const actors = findAllByKey(payload, "messaging_actor");
    for (const a of actors) {
      const u = asRecord(a);
      const id = u.id ? String(u.id) : "";
      if (!id || !u.name) continue;
      result[id] = {
        id,
        name: String(u.name),
        firstName: typeof u.short_name === "string" ? u.short_name : undefined,
        profileUrl: typeof u.url === "string" ? u.url : undefined,
        thumbSrc: typeof asRecord(u.big_image_src).uri === "string" ? String(asRecord(u.big_image_src).uri) : undefined,
      };
    }
  }

  return result;
}
