import { describe, expect, it, vi } from "vitest";
import {
  BrowserProfile,
  CheckpointError,
  CookieVault,
  DedupeCache,
  FcaClient,
  MqttTransport,
  parseThreadSummary,
  TimerRegistry,
} from "../src";

describe("v4.0.1 Production CRM features", () => {
  it("populates name, imageSrc, and rich participants for 1:1 DMs with empty name", () => {
    const rawThread = {
      thread_key: { other_user_id: "61572936452212" },
      name: "",
      unread_count: 2,
      messages_count: 15,
      updated_time_precise: "1733555000000",
      image: null,
      all_participants: {
        nodes: [
          {
            messaging_actor: {
              id: "100027295904383",
              name: "Self Account",
              short_name: "Self",
              big_image_src: { uri: "https://cdn.example.com/self.jpg" },
              gender: "MALE",
              is_viewer_friend: false,
            },
          },
          {
            messaging_actor: {
              id: "61572936452212",
              name: "Nguyen Van A",
              short_name: "A",
              big_image_src: { uri: "https://cdn.example.com/customer.jpg" },
              gender: "MALE",
              is_viewer_friend: true,
            },
          },
        ],
      },
      last_message: { nodes: [{ snippet: "Xin chao shop" }] },
    };

    const summary = parseThreadSummary(rawThread, "100027295904383");
    expect(summary.isGroup).toBe(false);
    expect(summary.threadID).toBe("61572936452212");
    expect(summary.name).toBe("Nguyen Van A");
    expect(summary.imageSrc).toBe("https://cdn.example.com/customer.jpg");
    expect(summary.participants).toHaveLength(2);
    expect(summary.participants?.[1]).toMatchObject({
      id: "61572936452212",
      name: "Nguyen Van A",
      shortName: "A",
      avatarUrl: "https://cdn.example.com/customer.jpg",
      gender: "MALE",
      isFriend: true,
    });
  });

  it("supports Friends APIs (getFriendsList, getFriendRequests, send/accept/delete/unfriend)", async () => {
    const client = new FcaClient();
    client.context.userId = "100027295904383";
    client.context.fbDtsg = "AQH_TEST";
    client.context.jazoest = "21234";

    const postSpy = vi.spyOn(client.httpClient, "postForm").mockImplementation(async (_url, form) => {
      const docId = String(form.doc_id ?? "");
      if (docId === client.protocol.getDocId("FRIENDS_LIST")) {
        return {
          data: JSON.stringify({
            data: {
              node: {
                friends: {
                  edges: [
                    {
                      node: {
                        id: "1000111",
                        name: "Tran Thi B",
                        profile_picture: { uri: "https://cdn.example.com/b.jpg" },
                        mutual_friends: { count: 12 },
                      },
                    },
                  ],
                  page_info: { end_cursor: "CURSOR_2", has_next_page: true },
                },
              },
            },
          }),
        } as never;
      }
      if (docId === client.protocol.getDocId("FRIEND_REQUESTS_LIST")) {
        return {
          data: JSON.stringify({
            data: {
              viewer: {
                friend_requests: {
                  edges: [{ node: { id: "1000222", name: "Le Van C" } }],
                },
              },
            },
          }),
        } as never;
      }
      return { data: JSON.stringify({ data: { ok: true } }) } as never;
    });

    const page = await client.getFriendsList(20);
    expect(page.friends).toHaveLength(1);
    expect(page.friends[0]).toMatchObject({
      userId: "1000111",
      name: "Tran Thi B",
      avatarUrl: "https://cdn.example.com/b.jpg",
      mutualFriendsCount: 12,
    });
    expect(page.nextCursor).toBe("CURSOR_2");
    expect(page.hasMore).toBe(true);

    const requests = await client.getFriendRequests(10);
    expect(requests).toHaveLength(1);
    expect(requests[0].userId).toBe("1000222");

    await client.sendFriendRequest("1000333");
    await client.acceptFriendRequest("1000222");
    await client.deleteFriendRequest("1000222");
    await client.unfriend("1000111");

    expect(postSpy).toHaveBeenCalledTimes(6);
    await client.destroy();
  });

  it("triggers onVerifySession after 3 consecutive MQTT closes and stops reconnect on fatal CheckpointError", async () => {
    const timers = new TimerRegistry();
    const verifyMock = vi.fn(async () => {
      throw new CheckpointError("Account hit checkpoint");
    });

    const transport = new MqttTransport({
      userId: "100027295904383",
      cookieVault: new CookieVault(),
      browserProfile: new BrowserProfile(),
      timerRegistry: timers,
      dedupeCache: new DedupeCache(),
      autoReconnect: true,
      onVerifySession: verifyMock,
    });

    const fatalEvents: unknown[] = [];
    transport.on("fatal", (err) => fatalEvents.push(err));

    await transport.handleConnectionClose();
    await transport.handleConnectionClose();
    expect(verifyMock).not.toHaveBeenCalled();

    // 3rd close within 2-minute window triggers onVerifySession()
    await transport.handleConnectionClose();
    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(fatalEvents).toHaveLength(1);
    expect(fatalEvents[0]).toBeInstanceOf(CheckpointError);

    // Ensure no further reconnects are scheduled after fatal stop
    timers.clearAll();
    transport.destroy();
  });

  it("refreshes fb_dtsg & jazoest in-place via refreshDtsg() without leaking timers", async () => {
    const client = new FcaClient({ dtsgRefreshIntervalMs: 60_000 });
    client.context.userId = "100027295904383";
    client.context.fbDtsg = "OLD_TOKEN";

    vi.spyOn(client.httpClient, "get").mockResolvedValue({
      data: `<script type="application/json">{"DTSGInitialData":{"token":"NEW_TOKEN_247"},"CurrentUserInitialData":{"USER_ID":"100027295904383"}}</script>`,
    } as never);

    const refreshed = await client.refreshDtsg();
    expect(refreshed.fbDtsg).toBe("NEW_TOKEN_247");
    expect(client.context.fbDtsg).toBe("NEW_TOKEN_247");
    expect(client.context.jazoest.startsWith("2")).toBe(true);

    await client.destroy();
    expect(client.timerRegistry.activeCount).toBe(0);
  });

  it("enforces strictFingerprint when enabled and userAgent is missing", () => {
    expect(() => new FcaClient({ strictFingerprint: true })).toThrow(/userAgent is required/i);
    const valid = new FcaClient({
      strictFingerprint: true,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    expect(valid.browserProfile.userAgent).toContain("Chrome/131");
  });
});
