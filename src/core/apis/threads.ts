import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import { parseThreadHistory, parseThreadSummary } from "../../protocol/parsers/threadParser";
import type { ThreadHistoryPage, ThreadSummary } from "../../types/models";
import type { SessionContext } from "../SessionContext";

export function createThreadApis(ctx: SessionContext) {
  async function getThreadList(
    limit = 20,
    timestamp: number | null = null,
    tags: string[] = ["INBOX"]
  ): Promise<ThreadSummary[]> {
    const form = {
      ...ctx.getBaseForm(),
      queries: JSON.stringify({
        o0: {
          doc_id: ctx.protocol.getDocId("GET_THREAD_LIST"),
          query_params: {
            limit,
            before: timestamp,
            tags,
            includeDeliveryReceipts: true,
            includeSeqID: false,
          },
        },
      }),
    };

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL_BATCH, form);
    const parsed = parseFacebookJson<{
      o0?: { data?: { viewer?: { message_threads?: { nodes?: unknown[] } } } };
    }>(res.data);

    const nodes = parsed.o0?.data?.viewer?.message_threads?.nodes ?? [];
    return nodes.map((n) => parseThreadSummary(n, ctx.userId));
  }

  async function getThreadInfo(threadID: string): Promise<ThreadSummary | null> {
    const form = {
      ...ctx.getBaseForm(),
      queries: JSON.stringify({
        o0: {
          doc_id: ctx.protocol.getDocId("GET_THREAD_INFO"),
          query_params: { id: threadID, message_limit: 0, load_messages: false, load_read_receipts: false },
        },
      }),
    };

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL_BATCH, form);
    const parsed = parseFacebookJson<{
      o0?: { data?: { message_thread?: unknown } };
    }>(res.data);

    const raw = parsed.o0?.data?.message_thread;
    return raw ? parseThreadSummary(raw, ctx.userId) : null;
  }

  async function getThreadHistory(
    threadID: string,
    amount = 20,
    timestamp?: number
  ): Promise<ThreadHistoryPage> {
    const form = {
      ...ctx.getBaseForm(),
      queries: JSON.stringify({
        o0: {
          doc_id: ctx.protocol.getDocId("GET_THREAD_HISTORY"),
          query_params: {
            id: threadID,
            message_limit: amount,
            load_messages: true,
            load_read_receipts: false,
            before: timestamp ?? null,
          },
        },
      }),
    };

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL_BATCH, form);
    const parsed = parseFacebookJson<{
      o0?: { data?: { message_thread?: { messages?: { nodes?: unknown[] } } } };
    }>(res.data);

    const nodes = parsed.o0?.data?.message_thread?.messages?.nodes ?? [];
    return parseThreadHistory(threadID, nodes);
  }

  async function createGroup(userIds: string[], title?: string): Promise<{ threadID: string }> {
    if (!Array.isArray(userIds) || userIds.length < 2) {
      throw new ValidationError("createGroup requires at least 2 userIds");
    }

    const otid = ctx.generateOfflineThreadingId();
    const form: Record<string, unknown> = {
      ...ctx.getBaseForm(),
      client: "mercury",
      action_type: "ma-type:user-generated-message",
      body: title ? `Created group: ${title}` : "",
      ephemeral_ttl_mode: "0",
      has_attachment: false,
      message_id: otid,
      offline_threading_id: otid,
      source: "source:chat:web",
      timestamp: Date.now(),
    };

    userIds.forEach((uid, idx) => {
      form[`specific_to_list[${idx}]`] = `fbid:${uid}`;
    });
    form[`specific_to_list[${userIds.length}]`] = `fbid:${ctx.userId}`;

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.CREATE_GROUP, form);
    const parsed = parseFacebookJson<{
      payload?: { actions?: Array<{ thread_fbid?: string }> };
    }>(res.data);

    const threadID = parsed.payload?.actions?.[0]?.thread_fbid ?? "";
    if (title && threadID && ctx.mqttTransport) {
      await changeThreadName(threadID, title);
    }
    return { threadID };
  }

  async function addUserToGroup(userIds: string | string[], threadID: string): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("addUserToGroup requires an active MQTT connection");
    }
    const ids = Array.isArray(userIds) ? userIds : [userIds];
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("ADD_PARTICIPANTS"),
            payload: JSON.stringify({
              thread_key: threadID,
              contact_ids: ids.map(Number),
              sync_group: 1,
            }),
            queue_name: threadID,
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function removeUserFromGroup(userId: string, threadID: string): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("removeUserFromGroup requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("REMOVE_PARTICIPANT"),
            payload: JSON.stringify({
              thread_id: threadID,
              contact_id: Number(userId),
            }),
            queue_name: "remove_participant_v2",
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function changeAdminStatus(
    threadID: string,
    adminIds: string | string[],
    isAdmin: boolean
  ): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("changeAdminStatus requires an active MQTT connection");
    }
    const ids = Array.isArray(adminIds) ? adminIds : [adminIds];
    for (const uid of ids) {
      await ctx.mqttTransport.publishLightspeedRequest({
        app_id: ctx.protocol.appId,
        payload: {
          tasks: [
            {
              label: ctx.protocol.getTaskLabel("CHANGE_ADMIN_STATUS"),
              payload: JSON.stringify({
                thread_key: threadID,
                contact_id: Number(uid),
                is_admin: isAdmin ? 1 : 0,
              }),
              queue_name: "admin_status",
              task_id: 0,
            },
          ],
          version_id: ctx.protocol.versionId,
        },
        type: 3,
      });
    }
  }

  async function muteThread(threadID: string, muteSeconds: number): Promise<void> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.MUTE_THREAD, {
      ...ctx.getBaseForm(),
      thread_fbid: threadID,
      mute_settings: muteSeconds,
    });
    parseFacebookJson(res.data);
  }

  async function archiveThread(threadID: string, archive: boolean): Promise<void> {
    const form: Record<string, unknown> = { ...ctx.getBaseForm() };
    form[`ids[${threadID}]`] = archive;
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.ARCHIVE_THREAD, form);
    parseFacebookJson(res.data);
  }

  async function deleteThread(threadID: string): Promise<void> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.DELETE_THREAD, {
      ...ctx.getBaseForm(),
      "ids[0]": threadID,
    });
    parseFacebookJson(res.data);
  }

  async function changeThreadName(threadID: string, newName: string): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("changeThreadName requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("CHANGE_THREAD_NAME"),
            payload: JSON.stringify({ thread_key: threadID, thread_name: newName, sync_group: 1 }),
            queue_name: threadID,
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function changeNickname(
    threadID: string,
    participantID: string,
    nickname: string
  ): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("changeNickname requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("CHANGE_NICKNAME"),
            payload: JSON.stringify({
              thread_key: threadID,
              contact_id: participantID,
              nickname,
              sync_group: 1,
            }),
            queue_name: "thread_nickname",
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function changeThreadEmoji(threadID: string, emoji: string): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("changeThreadEmoji requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("CHANGE_EMOJI"),
            payload: JSON.stringify({ thread_key: threadID, custom_emoji: emoji, sync_group: 1 }),
            queue_name: "thread_quick_reaction",
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  return {
    getThreadList,
    getThreadInfo,
    getThreadHistory,
    createGroup,
    addUserToGroup,
    removeUserFromGroup,
    changeAdminStatus,
    muteThread,
    archiveThread,
    deleteThread,
    changeThreadName,
    changeNickname,
    changeThreadEmoji,
  };
}
