import FormData from "form-data";
import { Readable } from "stream";
import { ValidationError } from "../../errors/FcaError";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type {
  AttachmentUploadInput,
  SendMessagePayload,
  SendMessageResult,
} from "../../types/models";
import type { SessionContext } from "../SessionContext";

function normalizeAttachmentList(
  input?: AttachmentUploadInput | AttachmentUploadInput[]
): AttachmentUploadInput[] {
  if (!input) return [];
  return Array.isArray(input) ? input : [input];
}

async function uploadAttachments(
  ctx: SessionContext,
  attachments: AttachmentUploadInput[]
): Promise<Array<Record<string, unknown>>> {
  const uploaded: Array<Record<string, unknown>> = [];

  for (const item of attachments) {
    const form = new FormData();
    const base = ctx.getBaseForm();
    for (const [k, v] of Object.entries(base)) {
      form.append(k, String(v));
    }

    if (Buffer.isBuffer(item)) {
      form.append("upload_1024", item, { filename: "attachment.bin" });
    } else if (item instanceof Readable) {
      form.append("upload_1024", item);
    } else {
      form.append("upload_1024", item.stream, {
        filename: item.filename ?? "attachment.bin",
        contentType: item.contentType,
      });
    }

    const res = await ctx.httpClient.postMultipart<string>(FB_ENDPOINTS.UPLOAD_ATTACHMENT, form);
    const parsed = parseFacebookJson<{ payload?: { metadata?: Array<Record<string, unknown>> } }>(
      res.data
    );
    const meta = parsed.payload?.metadata?.[0];
    if (meta) {
      uploaded.push(meta);
    }
  }

  return uploaded;
}

export function createMessagingApis(ctx: SessionContext) {
  async function sendMessage(
    message: string | SendMessagePayload,
    threadID: string,
    replyToMessageID?: string
  ): Promise<SendMessageResult> {
    if (!threadID) {
      throw new ValidationError("threadID is required");
    }

    const payload: SendMessagePayload =
      typeof message === "string" ? { body: message } : message;

    const otid = ctx.generateOfflineThreadingId();
    const form: Record<string, unknown> = {
      ...ctx.getBaseForm(),
      client: "mercury",
      action_type: "ma-type:user-generated-message",
      body: payload.body ?? "",
      ephemeral_ttl_mode: "0",
      has_attachment: false,
      message_id: otid,
      offline_threading_id: otid,
      source: "source:chat:web",
      timestamp: Date.now(),
      other_user_fbid: threadID,
      thread_fbid: threadID,
    };

    if (replyToMessageID) {
      form.replied_to_message_id = replyToMessageID;
    }

    if (payload.sticker) {
      form.sticker_id = payload.sticker;
      form.has_attachment = true;
    }

    if (payload.emoji) {
      form.body = payload.emoji;
      form["tags[0]"] = `hot_emoji_size:${payload.emojiSize ?? "small"}`;
    }

    if (payload.mentions && payload.mentions.length > 0) {
      payload.mentions.forEach((m, idx) => {
        const offset = m.fromIndex ?? (payload.body ?? "").indexOf(m.tag);
        if (offset >= 0) {
          form[`profile_xmd[${idx}][offset]`] = offset;
          form[`profile_xmd[${idx}][length]`] = m.tag.length;
          form[`profile_xmd[${idx}][id]`] = m.id;
          form[`profile_xmd[${idx}][type]`] = "p";
        }
      });
    }

    const attachments = normalizeAttachmentList(payload.attachment);
    if (attachments.length > 0) {
      const uploaded = await uploadAttachments(ctx, attachments);
      form.has_attachment = true;
      uploaded.forEach((meta, idx) => {
        if (meta.image_id) form[`image_ids[${idx}]`] = meta.image_id;
        if (meta.gif_id) form[`gif_ids[${idx}]`] = meta.gif_id;
        if (meta.file_id) form[`file_ids[${idx}]`] = meta.file_id;
        if (meta.video_id) form[`video_ids[${idx}]`] = meta.video_id;
        if (meta.audio_id) form[`audio_ids[${idx}]`] = meta.audio_id;
      });
    }

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.SEND_MESSAGE, form);
    const parsed = parseFacebookJson<{
      payload?: { actions?: Array<{ message_id?: string; timestamp?: number }> };
    }>(res.data);

    const action = parsed.payload?.actions?.[0];
    return {
      threadID,
      messageID: action?.message_id ?? otid,
      timestamp: action?.timestamp ?? Date.now(),
    };
  }

  async function sendMessageMqtt(
    message: string | SendMessagePayload,
    threadID: string,
    replyToMessageID?: string
  ): Promise<SendMessageResult> {
    if (!ctx.mqttTransport) {
      return sendMessage(message, threadID, replyToMessageID);
    }

    const payload: SendMessagePayload =
      typeof message === "string" ? { body: message } : message;
    const otid = ctx.generateOfflineThreadingId();

    const taskPayload = {
      thread_id: threadID,
      otid,
      source: 0,
      send_type: 1,
      text: payload.body ?? "",
      ...(replyToMessageID
        ? {
            reply_metadata: {
              reply_source_id: replyToMessageID,
              reply_source_type: 1,
              reply_type: 0,
            },
          }
        : {}),
    };

    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("SEND_MESSAGE"),
            payload: JSON.stringify(taskPayload),
            queue_name: threadID,
            task_id: 0,
          },
        ],
        epoch_id: Number(otid.slice(-9)),
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });

    return { threadID, messageID: otid, timestamp: Date.now() };
  }

  async function editMessage(text: string, messageID: string): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("editMessage requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("EDIT_MESSAGE"),
            payload: JSON.stringify({ message_id: messageID, text }),
            queue_name: "edit_message",
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function unsendMessage(messageID: string): Promise<void> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.UNSEND_MESSAGE, {
      ...ctx.getBaseForm(),
      message_id: messageID,
    });
    parseFacebookJson(res.data);
  }

  async function setMessageReaction(reaction: string, messageID: string): Promise<void> {
    const form = {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("SET_MESSAGE_REACTION"),
      variables: JSON.stringify({
        data: {
          client_mutation_id: ctx.generateOfflineThreadingId(),
          actor_id: ctx.pageId ?? ctx.userId,
          action: reaction ? "ADD_REACTION" : "REMOVE_REACTION",
          message_id: messageID,
          reaction,
        },
      }),
    };
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, form);
    parseFacebookJson(res.data);
  }

  async function sendTypingIndicator(threadID: string, isTyping = true): Promise<void> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.TYPING_INDICATOR, {
      ...ctx.getBaseForm(),
      typ: isTyping ? 1 : 0,
      to: threadID,
      thread: threadID,
      source: "mercury-chat",
    });
    parseFacebookJson(res.data);
  }

  async function markAsRead(threadID: string, read = true): Promise<void> {
    const form: Record<string, unknown> = {
      ...ctx.getBaseForm(),
      watermarkTimestamp: Date.now(),
      shouldSendReadReceipt: true,
      source: "PagesManagerMessagesInterface",
    };
    form[`ids[${threadID}]`] = read;
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.MARK_AS_READ, form);
    parseFacebookJson(res.data);
  }

  async function markAsDelivered(threadID: string, messageID: string): Promise<void> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.MARK_AS_DELIVERED, {
      ...ctx.getBaseForm(),
      "message_ids[0]": messageID,
      [`thread_ids[${threadID}][0]`]: messageID,
    });
    parseFacebookJson(res.data);
  }

  async function pinMessage(threadID: string, messageID: string, pin = true): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("pinMessage requires an active MQTT connection");
    }
    const label = pin
      ? ctx.protocol.getTaskLabel("PIN_MESSAGE")
      : ctx.protocol.getTaskLabel("UNPIN_MESSAGE");
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label,
            payload: JSON.stringify({
              thread_key: Number(threadID),
              message_id: messageID,
              timestamp_ms: Date.now(),
            }),
            queue_name: `pin_msg_v2_${threadID}`,
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function shareContact(contactId: string, threadID: string, text = ""): Promise<void> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("shareContact requires an active MQTT connection");
    }
    await ctx.mqttTransport.publishLightspeedRequest({
      app_id: ctx.protocol.appId,
      payload: {
        tasks: [
          {
            label: ctx.protocol.getTaskLabel("SHARE_CONTACT"),
            payload: JSON.stringify({
              contact_id: contactId,
              sync_group: 1,
              text,
              thread_id: threadID,
            }),
            queue_name: "messenger_contact_sharing",
            task_id: 0,
          },
        ],
        version_id: ctx.protocol.versionId,
      },
      type: 3,
    });
  }

  async function searchStickers(query: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("STICKER_SEARCH"),
      variables: JSON.stringify({ search_query: query }),
    });
    return parseFacebookJson(res.data);
  }

  return {
    sendMessage,
    sendMessageMqtt,
    editMessage,
    unsendMessage,
    setMessageReaction,
    sendTypingIndicator,
    markAsRead,
    markAsDelivered,
    pinMessage,
    shareContact,
    searchStickers,
  };
}
