import { describe, expect, it, vi } from "vitest";
import {
  CheckpointError,
  FcaClient,
  parseThreadSummary,
  Reactions,
  ThreadFolder,
  ThreadType,
} from "../src";

describe("zca-js alignment (Enums, callGraphQL, callLightspeed)", () => {
  it("exports ThreadType, Reactions, and ThreadFolder enums and sets threadType on ThreadSummary", () => {
    expect(ThreadType.User).toBe(0);
    expect(ThreadType.Group).toBe(1);
    expect(Reactions.LOVE).toBe("❤️");
    expect(ThreadFolder.INBOX).toBe("INBOX");

    const dm = parseThreadSummary({ thread_key: { other_user_id: "1001" } });
    const grp = parseThreadSummary({ thread_key: { thread_fbid: "2002" } });

    expect(dm.threadType).toBe(ThreadType.User);
    expect(grp.threadType).toBe(ThreadType.Group);
  });

  it("supports callGraphQL() with both DocIdKey and raw numeric doc_id, and classifies checkpoint errors", async () => {
    const client = new FcaClient();
    client.context.userId = "100027295904383";
    client.context.fbDtsg = "AQH_TEST";
    client.context.jazoest = "21234";

    const spy = vi
      .spyOn(client.httpClient, "postForm")
      .mockResolvedValueOnce({ data: 'for (;;);{"data":{"ok":true}}' } as never)
      .mockResolvedValueOnce({ data: JSON.stringify({ error: 1357004, errorSummary: "Checkpoint" }) } as never);

    const res = await client.callGraphQL<{ data: { ok: boolean } }>("GET_THREAD_LIST", { limit: 5 });
    expect(res.data.ok).toBe(true);
    expect(spy.mock.calls[0][1].doc_id).toBe(client.protocol.getDocId("GET_THREAD_LIST"));

    await expect(client.callGraphQL("9999999999999999", {})).rejects.toBeInstanceOf(CheckpointError);
    await client.destroy();
  });

  it("rejects callLightspeed() with ValidationError when MQTT is not connected", async () => {
    const client = new FcaClient();
    await expect(client.callLightspeed("SEND_MESSAGE", { text: "hi" }, "1001")).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    await client.destroy();
  });
});
