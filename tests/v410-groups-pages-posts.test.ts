import { describe, expect, it, vi } from "vitest";
import { FcaClient } from "../src";

describe("v4.1.0 Posts, Reactions, Groups, Pages & Scrapers Backtest", () => {
  it("executes reactToPost, replyToComment, sharePost, and cancelSentFriendRequest with proper variables", async () => {
    const client = new FcaClient({
      protocolOverrides: {
        docIds: { POST_REACT: "999000111222" },
      },
    });
    client.context.userId = "1000888999";
    client.context.fbDtsg = "AQH_DTSG";
    client.context.jazoest = "22111";

    const calls: Array<{ doc_id: string; variables: Record<string, unknown> }> = [];
    vi.spyOn(client.httpClient, "postForm").mockImplementation(async (_url, form) => {
      calls.push({
        doc_id: String(form.doc_id),
        variables: JSON.parse(String(form.variables)),
      });
      return { data: 'for (;;);{"data":{"ok":true}}' } as never;
    });

    await client.reactToPost("123456789", "LOVE");
    expect(calls[0].doc_id).toBe("999000111222");
    expect((calls[0].variables.input as Record<string, unknown>).feedback_reaction).toBe(2);
    expect((calls[0].variables.input as Record<string, unknown>).feedback_id).toBe(
      Buffer.from("feedback:123456789").toString("base64")
    );

    await client.replyToComment("987654", "Cam on ban!");
    expect((calls[1].variables.input as Record<string, unknown>).message).toEqual({
      text: "Cam on ban!",
    });

    await client.sharePost("555666", { caption: "Deal hot", targetGroupId: "777888" });
    expect((calls[2].variables.input as Record<string, unknown>).shareable_id).toBe("555666");
    expect((calls[2].variables.input as Record<string, unknown>).audience).toEqual({
      to_id: "777888",
    });

    await client.cancelSentFriendRequest("1000444");
    expect(
      (calls[3].variables.input as Record<string, unknown>).cancelled_friend_requestee_id
    ).toBe("1000444");

    await client.likePage("2000111", true);
    await client.inviteFriendsToLikePage("2000111", ["10001", "10002"]);
    await client.joinGroup("3000111", [{ questionId: "q1", answer: "Dong y" }]);
    await client.leaveGroup("3000111");
    await client.inviteFriendsToGroup("3000111", ["10001"]);

    expect(calls).toHaveLength(9);
    await client.destroy();
  });

  it("parses Groups, Group Feed, Post Reactors, Post Comments (with hidden flag), and Group Members", async () => {
    const client = new FcaClient();
    client.context.userId = "1000888999";
    client.context.fbDtsg = "AQH_DTSG";
    client.context.jazoest = "22111";

    vi.spyOn(client.httpClient, "postForm").mockImplementation(async (_url, form) => {
      const docId = String(form.doc_id);
      if (docId === client.protocol.getDocId("GROUPS_JOINED_LIST")) {
        return {
          data: JSON.stringify({
            data: {
              viewer: {
                groups: {
                  edges: [
                    {
                      node: {
                        __typename: "Group",
                        id: "888001",
                        name: "Cong Dong Kinh Doanh Online",
                        visibility: "PUBLIC",
                        group_member_profiles: { count: 125000 },
                        can_viewer_join_without_approval: true,
                      },
                    },
                  ],
                  page_info: { end_cursor: "GRP_NEXT", has_next_page: true },
                },
              },
            },
          }),
        } as never;
      }

      if (docId === client.protocol.getDocId("GROUP_FEED")) {
        return {
          data: JSON.stringify({
            data: {
              node: {
                group_feed: {
                  edges: [
                    {
                      node: {
                        post_id: "900100",
                        creation_time: 1734000000,
                        actors: [{ id: "100055", name: "Chu Shop A" }],
                        message: { text: "Can tim nguon hang si SĐT 0912345678" },
                        feedback: {
                          id: "ZmVlZGJhY2s6OTAwMTAw",
                          reaction_count: { count: 42 },
                          total_comment_count: { count: 15 },
                        },
                      },
                    },
                  ],
                  page_info: { end_cursor: "FEED_NEXT", has_next_page: false },
                },
              },
            },
          }),
        } as never;
      }

      if (docId === client.protocol.getDocId("POST_COMMENTS")) {
        return {
          data: JSON.stringify({
            data: {
              node: {
                comments: {
                  edges: [
                    {
                      node: {
                        legacy_fbid: "cmt_1",
                        author: { id: "100077", name: "Khach Hang VIP" },
                        body: { text: "Tu van minh so 0988777666 nhe" },
                        is_hidden_by_viewer: true,
                      },
                    },
                  ],
                  page_info: { end_cursor: "CMT_2", has_next_page: true },
                },
              },
            },
          }),
        } as never;
      }

      return {
        data: JSON.stringify({
          data: {
            edges: [
              {
                node: {
                  id: "100099",
                  name: "Reactor User",
                  profile_picture: { uri: "https://cdn.fb.com/u.jpg" },
                },
              },
            ],
            page_info: { end_cursor: "USR_2", has_next_page: false },
          },
        }),
      } as never;
    });

    const groups = await client.getJoinedGroups(10);
    expect(groups.items).toHaveLength(1);
    expect(groups.items[0]).toMatchObject({
      groupId: "888001",
      name: "Cong Dong Kinh Doanh Online",
      memberCount: 125000,
      requiresApproval: false,
    });
    expect(groups.nextCursor).toBe("GRP_NEXT");

    const feed = await client.getGroupFeed("888001", 10);
    expect(feed.items[0]).toMatchObject({
      postId: "900100",
      authorName: "Chu Shop A",
      reactionCount: 42,
      commentCount: 15,
    });

    const comments = await client.getPostComments("900100", 20, undefined, true);
    expect(comments.items[0]).toMatchObject({
      commentId: "cmt_1",
      authorId: "100077",
      text: "Tu van minh so 0988777666 nhe",
      isHidden: true,
    });

    const reactors = await client.getPostReactors("900100", 20);
    expect(reactors.items[0].userId).toBe("100099");

    const members = await client.getGroupMembers("888001", 20);
    expect(members.items[0].name).toBe("Reactor User");

    await client.destroy();
  });
});
