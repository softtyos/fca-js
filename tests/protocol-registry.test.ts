import { describe, expect, it } from "vitest";
import { DEFAULT_DOC_IDS, FcaClient, ProtocolRegistry } from "../src";

describe("ProtocolRegistry", () => {
  it("contains valid numeric doc_ids for all default entries", () => {
    const entries = Object.entries(DEFAULT_DOC_IDS);
    expect(entries.length).toBeGreaterThan(20);
    for (const [key, value] of entries) {
      expect(value, `doc_id for ${key}`).toMatch(/^\d+$/);
    }
  });

  it("supports per-instance runtime protocolOverrides without mutating defaults", async () => {
    const regA = new ProtocolRegistry({
      docIds: { GET_THREAD_LIST: "9999999999999999" },
      lightspeed: { versionId: "1111111111111111" },
    });
    const regB = new ProtocolRegistry();

    expect(regA.getDocId("GET_THREAD_LIST")).toBe("9999999999999999");
    expect(regB.getDocId("GET_THREAD_LIST")).toBe(DEFAULT_DOC_IDS.GET_THREAD_LIST);
    expect(regA.versionId).toBe("1111111111111111");

    const client = new FcaClient({
      protocolOverrides: { docIds: { SET_MESSAGE_REACTION: "8888888888888888" } },
    });
    expect(client.protocol.getDocId("SET_MESSAGE_REACTION")).toBe("8888888888888888");
    await client.destroy();
  });
});
