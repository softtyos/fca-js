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
    return nodes.map(parseThreadSummary);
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
    return raw ? parseThreadSummary(raw) : null;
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
    changeThreadName,
    changeNickname,
    changeThreadEmoji,
  };
}
