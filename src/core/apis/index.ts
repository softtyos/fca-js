import type { SessionContext } from "../SessionContext";
import { createCustomApis } from "./custom";
import { createFriendApis } from "./friends";
import { createMessagingApis } from "./messaging";
import { createSocialApis } from "./social";
import { createThreadApis } from "./threads";
import { createUserApis } from "./users";

export type FcaApiMethods = ReturnType<typeof createMessagingApis> &
  ReturnType<typeof createThreadApis> &
  ReturnType<typeof createUserApis> &
  ReturnType<typeof createFriendApis> &
  ReturnType<typeof createSocialApis> &
  ReturnType<typeof createCustomApis>;

/**
 * 100% static top-level API registry (Bytenode & bundler safe — zero fs.readdirSync/dynamic require).
 */
export function buildStaticApiRegistry(ctx: SessionContext): FcaApiMethods {
  return {
    ...createMessagingApis(ctx),
    ...createThreadApis(ctx),
    ...createUserApis(ctx),
    ...createFriendApis(ctx),
    ...createSocialApis(ctx),
    ...createCustomApis(ctx),
  };
}
