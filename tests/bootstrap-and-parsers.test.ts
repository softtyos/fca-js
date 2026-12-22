import { describe, expect, it, vi } from "vitest";
import {
  findAllByKey,
  parseAttachment,
  parseBootstrapHtml,
  parseFacebookJson,
  parseMessageDelta,
} from "../src";

describe("Bootstrap & Protocol Parsers", () => {
  it("parses bootstrap HTML script[type=application/json] blocks", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <script type="application/json">
            {
              "require": [
                ["DTSGInitialData", [], {"token": "AQH_TEST_TOKEN_123"}],
                ["CurrentUserInitialData", [], {"USER_ID": "1000123456789"}],
                ["MqttWebConfig", [], {"endpoint": "wss://edge-chat.facebook.com/chat?region=prn"}]
              ],
              "DTSGInitialData": {"token": "AQH_TEST_TOKEN_123"},
              "CurrentUserInitialData": {"USER_ID": "1000123456789"},
              "MqttWebConfig": {"endpoint": "wss://edge-chat.facebook.com/chat?region=prn"},
              "irisSeqID": "998877",
              "client_revision": 1012345678
            }
          </script>
        </head>
        <body></body>
      </html>
    `;

    const data = parseBootstrapHtml(html);
    expect(data.userId).toBe("1000123456789");
    expect(data.fbDtsg).toBe("AQH_TEST_TOKEN_123");
    expect(data.jazoest.startsWith("2")).toBe(true);
    expect(data.mqttEndpoint).toBe("wss://edge-chat.facebook.com/chat?region=prn");
    expect(data.region).toBe("prn");
    expect(data.irisSeqId).toBe("998877");
    expect(data.revision).toBe(1012345678);
  });

  it("strips Facebook for (;;); prefix and parses JSON", () => {
    const parsed = parseFacebookJson<{ ok: boolean }>('for (;;);{"ok":true}');
    expect(parsed.ok).toBe(true);
  });

  it("parses NewMessage MQTT delta and photo attachments", () => {
    const delta = {
      class: "NewMessage",
      body: "Hello @Alice",
      messageMetadata: {
        actorFbId: "111",
        messageId: "mid.$abc123",
        offlineThreadingId: "999999",
        timestamp: "1700000000000",
        threadKey: { threadFbId: "222" },
      },
      data: {
        prng: JSON.stringify([{ i: "333", o: 6, l: 6 }]),
      },
      attachments: [
        {
          mercury: {
            blob_attachment: {
              __typename: "MessageImage",
              legacy_attachment_id: "img_1",
              filename: "pic.jpg",
              large_preview: { uri: "https://cdn.example.com/pic.jpg", width: 800, height: 600 },
            },
          },
        },
      ],
    };

    const ev = parseMessageDelta(delta);
    expect(ev?.type).toBe("message");
    if (ev && ev.type === "message") {
      expect(ev.senderID).toBe("111");
      expect(ev.threadID).toBe("222");
      expect(ev.isGroup).toBe(true);
      expect(ev.mentions["333"]).toBe("@Alice");
      expect(ev.attachments).toHaveLength(1);
      expect(ev.attachments[0].type).toBe("photo");
      expect(ev.attachments[0].url).toBe("https://cdn.example.com/pic.jpg");
    }

    const sticker = parseAttachment({ mercury: { sticker_attachment: { id: "369239263222822" } } });
    expect(sticker.type).toBe("sticker");
    expect(sticker.stickerID).toBe("369239263222822");
  });

  it("traverses deeply nested JSON safely with circular reference protection", () => {
    const obj: Record<string, unknown> = { a: { b: { target: 42 } } };
    obj.self = obj;
    const found = findAllByKey(obj, "target");
    expect(found).toEqual([42]);
  });
});

describe("FcaClient.fetchBootstrapWithFallback", () => {
  it("falls back to web.facebook.com when www.facebook.com throws a transient network error", async () => {
    const { FcaClient } = await import("../src/core/FcaClient");
    const client = new FcaClient({ dtsgRefreshIntervalMs: 0 });
    const html = `<html><script>["DTSGInitialData",[],{"token":"test_dtsg_123"}]</script><input name="jazoest" value="22000" /></html>`;
    const getMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("connect ETIMEDOUT 157.240.0.35:443"))
      .mockResolvedValue({ data: html });
    (client as any).httpClient = { get: getMock };

    const parsed = await (client as any).fetchBootstrapWithFallback("100001");
    expect(parsed.fbDtsg).toBe("test_dtsg_123");
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(getMock.mock.calls[0][0]).toContain("www.facebook.com");
    expect(getMock.mock.calls[1][0]).toContain("web.facebook.com");
  });

  it("re-throws immediately on SessionExpiredError without trying fallback hosts", async () => {
    const { FcaClient } = await import("../src/core/FcaClient");
    const { SessionExpiredError } = await import("../src/errors/FcaError");
    const client = new FcaClient({ dtsgRefreshIntervalMs: 0 });
    const getMock = vi.fn().mockRejectedValueOnce(new SessionExpiredError("Session cookies expired"));
    (client as any).httpClient = { get: getMock };

    await expect((client as any).fetchBootstrapWithFallback("100001")).rejects.toThrow(
      SessionExpiredError,
    );
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});
