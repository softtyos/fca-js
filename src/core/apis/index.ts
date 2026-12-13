import type { SessionContext } from "../SessionContext";
import { createCustomApis } from "./custom";
import { createFriendApis } from "./friends";
import { createGroupApis } from "./groups";
import { createHealthApis } from "./health";
import { createMessagingApis } from "./messaging";
import { createPageApis } from "./pages";
import { createScraperApis } from "./scrapers";
import { createSocialApis } from "./social";
import { createThreadApis } from "./threads";
import { createUserApis } from "./users";

export type FcaApiMethods = ReturnType<typeof createMessagingApis> &
  ReturnType<typeof createThreadApis> &
  ReturnType<typeof createUserApis> &
  ReturnType<typeof createFriendApis> &
  ReturnType<typeof createSocialApis> &
  ReturnType<typeof createGroupApis> &
  ReturnType<typeof createPageApis> &
  ReturnType<typeof createScraperApis> &
  ReturnType<typeof createHealthApis> &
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
    ...createGroupApis(ctx),
    ...createPageApis(ctx),
    ...createScraperApis(ctx),
    ...createHealthApis(ctx),
    ...createCustomApis(ctx),
  };
}
