import { describe, expect, it } from "vitest";
import { DedupeCache, FcaClient, login, TimerRegistry } from "../src";

describe("Lifecycle cleanup, TimerRegistry & DedupeCache", () => {
  it("clears all active timers on TimerRegistry.clearAll() and client.destroy()", async () => {
    const client = new FcaClient();
    client.timerRegistry.setTimeout(() => {}, 60_000);
    client.timerRegistry.setInterval(() => {}, 60_000);
    expect(client.timerRegistry.activeCount).toBe(2);

    await client.destroy();
    expect(client.timerRegistry.activeCount).toBe(0);
    expect(client.connectionState).toBe("destroyed");
  });

  it("resolves pending TimerRegistry.sleep() immediately on clearAll()", async () => {
    const timers = new TimerRegistry();
    let resolved = false;
    const sleepPromise = timers.sleep(30_000).then(() => {
      resolved = true;
    });
    timers.clearAll();
    await sleepPromise;
    expect(resolved).toBe(true);
    expect(timers.activeCount).toBe(0);
  });

  it("deduplicates message IDs and evicts oldest entries beyond maxSize", () => {
    const cache = new DedupeCache(3, 60_000);
    expect(cache.hasOrAdd("m1")).toBe(false);
    expect(cache.hasOrAdd("m1")).toBe(true);
    expect(cache.hasOrAdd("m2")).toBe(false);
    expect(cache.hasOrAdd("m3")).toBe(false);
    expect(cache.hasOrAdd("m4")).toBe(false); // evicts m1
    expect(cache.size).toBe(3);
    expect(cache.hasOrAdd("m1")).toBe(false);
  });

  it("rejects email/password login with ValidationError", async () => {
    await expect(login({ email: "a@b.com", password: "secret" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });
});
