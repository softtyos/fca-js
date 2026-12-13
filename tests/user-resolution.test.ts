import { describe, expect, it, vi } from "vitest";
import { FcaClient, parseMessageDelta, parseThreadSummary } from "../src";

describe("User name/avatar resolution across getThreadList, getUserInfo, and MQTT deltas", () => {
  it("resolves name, imageSrc, and thumbSrc for 1:1 and E2EE threads by filtering out selfUserId", () => {
    const e2eeThread = {
      thread_key: { thread_fbid: "999888777" },
      name: null,
      image: null,
      all_participants: {
        nodes: [
          {
            messaging_actor: {
              id: "100027295904383",
              name: "Self User",
              profile_picture: { uri: "https://cdn.example.com/self.jpg" },
            },
          },
          {
            messaging_actor: {
              id: "61500011122233",
              name: "Khach Hang E2EE",
              profile_picture: { uri: "https://cdn.example.com/e2ee.jpg" },
            },
          },
        ],
      },
      customization_info: {
        participant_customizations: [
          { participant_id: "61500011122233", nickname: "Anh Khach VIP" },
        ],
      },
    };

    const summary = parseThreadSummary(e2eeThread, "100027295904383");
    expect(summary.name).toBe("Khach Hang E2EE");
    expect(summary.imageSrc).toBe("https://cdn.example.com/e2ee.jpg");
    expect(summary.thumbSrc).toBe("https://cdn.example.com/e2ee.jpg");
  });

  it("batches getUserInfo in chunks of 25 and falls back to GET_THREAD_INFO when /chat/user_info/ returns empty", async () => {
    const client = new FcaClient();
    client.context.userId = "100027295904383";
    client.context.fbDtsg = "AQH_TEST";
    client.context.jazoest = "21234";

    const userInfoCalls: number[] = [];
    vi.spyOn(client.httpClient, "postForm").mockImplementation(async (url, form) => {
      if (url.includes("/chat/user_info/")) {
        const count = Object.keys(form).filter((k) => k.startsWith("ids[")).length;
        userInfoCalls.push(count);
        // Return empty for Fanpage/E2EE ID "999000111"
        return { data: JSON.stringify({ payload: { profiles: {} } }) } as never;
      }
      if (url.includes("/api/graphqlbatch/")) {
        return {
          data: JSON.stringify({
            o0: {
              data: {
                message_thread: {
                  thread_key: { other_user_id: "999000111" },
                  name: null,
                  all_participants: {
                    nodes: [
                      {
                        messaging_actor: {
                          id: "999000111",
                          name: "Softty Official Page",
                          profile_picture: { uri: "https://cdn.example.com/page.jpg" },
                        },
                      },
                    ],
                  },
                },
              },
            },
          }),
        } as never;
      }
      return { data: JSON.stringify({ data: {} }) } as never;
    });

    // Test fallback to GET_THREAD_INFO for Fanpage/stranger
    const res = await client.getUserInfo(["999000111"]);
    expect(res["999000111"]).toMatchObject({
      id: "999000111",
      name: "Softty Official Page",
      thumbSrc: "https://cdn.example.com/page.jpg",
    });

    // Test chunking 30 IDs -> 25 + 5
    userInfoCalls.length = 0;
    const thirtyIds = Array.from({ length: 30 }, (_, i) => String(2000000 + i));
    await client.getUserInfo(thirtyIds);
    expect(userInfoCalls).toEqual([25, 5]);

    await client.destroy();
  });

  it("attaches senderName and senderAvatar to IncomingMessageEvent when present in MQTT delta", () => {
    const delta = {
      class: "NewMessage",
      body: "Chao shop",
      actor: {
        name: "Nguyen Van B",
        profile_picture: { uri: "https://cdn.example.com/b.jpg" },
      },
      messageMetadata: {
        actorFbId: "100083072888461",
        messageId: "mid.$test123",
        timestamp: "1796777110358",
        threadKey: { threadFbId: "555666777" },
      },
    };

    const ev = parseMessageDelta(delta);
    expect(ev?.type).toBe("message");
    if (ev && ev.type === "message") {
      expect(ev.senderID).toBe("100083072888461");
      expect(ev.senderName).toBe("Nguyen Van B");
      expect(ev.senderAvatar).toBe("https://cdn.example.com/b.jpg");
    }
  });
});
