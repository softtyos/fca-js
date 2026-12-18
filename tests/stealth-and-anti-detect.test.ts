import type { AxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { capturedWsCalls, capturedMqttOpts } = vi.hoisted(() => ({
  capturedWsCalls: [] as Array<{ endpoint: string; options: Record<string, unknown> }>,
  capturedMqttOpts: [] as Array<Record<string, unknown>>,
}));

vi.mock("ws", async () => {
  const { EventEmitter } = await import("events");
  const { PassThrough } = await import("stream");
  class MockWebSocket extends EventEmitter {
    public static OPEN = 1;
    public readyState = 1;
    constructor(endpoint: string, options: Record<string, unknown>) {
      super();
      capturedWsCalls.push({ endpoint, options });
    }
    public terminate(): void {
      this.readyState = 3;
    }
    public static createWebSocketStream() {
      return new PassThrough();
    }
  }
  return { default: MockWebSocket };
});

vi.mock("mqtt", async () => {
  const { EventEmitter } = await import("events");
  class MockMqttClient extends EventEmitter {
    constructor(streamFactory: () => unknown, options: Record<string, unknown>) {
      super();
      capturedMqttOpts.push(options);
      streamFactory();
      queueMicrotask(() => {
        this.emit("connect");
      });
    }
    public subscribe(): void {}
    public publish(_topic: string, _payload: string, _opts?: unknown, cb?: (err?: Error) => void): void {
      cb?.();
    }
    public end(): void {}
  }
  return {
    default: { MqttClient: MockMqttClient },
    MqttClient: MockMqttClient,
  };
});

import {
  BrowserProfile,
  CookieVault,
  DedupeCache,
  FB_ENDPOINTS,
  FcaClient,
  MqttTransport,
  RealtimeGatewayStream,
  TimerRegistry,
} from "../src";

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readHeader(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const h = headers as { get?: (key: string) => unknown; [key: string]: unknown };
  if (typeof h.get === "function") {
    const val = h.get(name);
    return val !== undefined && val !== null ? String(val) : undefined;
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === lower && v !== undefined && v !== null) {
      return String(v);
    }
  }
  return undefined;
}

describe("Anti-detection, header consistency & session stability", () => {
  beforeEach(() => {
    capturedWsCalls.length = 0;
    capturedMqttOpts.length = 0;
  });

  it("uses a deterministic UUID v4 deviceId (never fca_) and passes Accept-Language on MQTT & Realtime WebSockets", async () => {
    const vault1 = new CookieVault();
    await vault1.importAppState([
      { key: "c_user", value: "100027295904383", domain: ".facebook.com", path: "/" },
      { key: "xs", value: "xs_secret", domain: ".facebook.com", path: "/" },
      { key: "datr", value: "datr_fixed_abc123", domain: ".facebook.com", path: "/" },
    ]);

    const profile = new BrowserProfile({ acceptLanguage: "vi-VN,vi;q=0.9,en-US;q=0.8" });
    const timers1 = new TimerRegistry();
    const transport1 = new MqttTransport({
      userId: "100027295904383",
      cookieVault: vault1,
      browserProfile: profile,
      timerRegistry: timers1,
      dedupeCache: new DedupeCache(),
    });
    await transport1.connect();

    const vault2 = new CookieVault();
    await vault2.importAppState([
      { key: "c_user", value: "100027295904383", domain: ".facebook.com", path: "/" },
      { key: "xs", value: "xs_secret", domain: ".facebook.com", path: "/" },
      { key: "datr", value: "datr_fixed_abc123", domain: ".facebook.com", path: "/" },
    ]);
    const timers2 = new TimerRegistry();
    const transport2 = new MqttTransport({
      userId: "100027295904383",
      cookieVault: vault2,
      browserProfile: profile,
      timerRegistry: timers2,
      dedupeCache: new DedupeCache(),
    });
    await transport2.connect();

    const explicitTimers = new TimerRegistry();
    const transportCustom = new MqttTransport({
      userId: "100027295904383",
      deviceId: "11111111-2222-4333-8444-555555555555",
      cookieVault: vault1,
      browserProfile: profile,
      timerRegistry: explicitTimers,
      dedupeCache: new DedupeCache(),
    });
    await transportCustom.connect();

    const payload1 = JSON.parse(String(capturedMqttOpts[0].username)) as { d: string };
    const payload2 = JSON.parse(String(capturedMqttOpts[1].username)) as { d: string };
    const payloadCustom = JSON.parse(String(capturedMqttOpts[2].username)) as { d: string };

    expect(payload1.d).not.toMatch(/fca_/i);
    expect(payload1.d).toMatch(UUID_V4_REGEX);
    expect(payload2.d).toBe(payload1.d);
    expect(payloadCustom.d).toBe("11111111-2222-4333-8444-555555555555");

    const wsHeaders = capturedWsCalls[0].options.headers as Record<string, string>;
    expect(wsHeaders["Accept-Language"]).toBe("vi-VN,vi;q=0.9,en-US;q=0.8");

    const gw = new RealtimeGatewayStream({ cookieVault: vault1, browserProfile: profile });
    const gwConnect = gw.connect();
    const lastWs = capturedWsCalls[capturedWsCalls.length - 1];
    expect((lastWs.options.headers as Record<string, string>)["Accept-Language"]).toBe(
      "vi-VN,vi;q=0.9,en-US;q=0.8"
    );
    gw.destroy();
    void gwConnect.catch(() => undefined);

    transport1.destroy();
    transport2.destroy();
    transportCustom.destroy();
    timers1.destroy();
    timers2.destroy();
    explicitTimers.destroy();
    vault1.clearTimers();
    vault2.clearTimers();
  });

  it("omits Origin/Referer on GET navigation while attaching Comet GraphQL headers natively without mutating caller form", async () => {
    const client = new FcaClient({
      protocolOverrides: {
        docIds: {
          FRIENDS_LIST: "9988776655443322",
        },
      },
    });
    client.context.userId = "100027295904383";
    client.context.fbDtsg = "AQH_TEST";
    client.context.jazoest = "21234";

    const capturedRequests: AxiosRequestConfig[] = [];
    const axiosInternal = (client.httpClient as unknown as {
      axiosInstance: { defaults: { adapter: unknown } };
    }).axiosInstance;

    axiosInternal.defaults.adapter = async (config: AxiosRequestConfig) => {
      capturedRequests.push(config);
      return {
        data: "{}",
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    // 1. GET navigation must NOT include Origin or Referer
    await client.httpClient.get(`${FB_ENDPOINTS.WWW_BASE}/`, undefined, {
      headers: client.browserProfile.getNavigationHeaders(),
    });
    const navReq = capturedRequests[0];
    expect(readHeader(navReq.headers, "Origin")).toBeUndefined();
    expect(readHeader(navReq.headers, "Referer")).toBeUndefined();
    expect(readHeader(navReq.headers, "Sec-Fetch-Mode")).toBe("navigate");

    // 2. Single GraphQL POST must include Origin, Referer, X-ASBD-ID, X-FB-Friendly-Name, and RelayModern
    const callerForm = {
      ...client.context.getBaseForm(),
      doc_id: "9988776655443322",
      variables: JSON.stringify({ count: 10 }),
    };
    await client.httpClient.postForm(FB_ENDPOINTS.GRAPHQL, callerForm);

    expect("fb_api_caller_class" in callerForm).toBe(false);
    expect("fb_api_req_friendly_name" in callerForm).toBe(false);

    const gqlReq = capturedRequests[1];
    expect(readHeader(gqlReq.headers, "Origin")).toBe("https://www.facebook.com");
    expect(readHeader(gqlReq.headers, "Referer")).toBe("https://www.facebook.com/");
    expect(readHeader(gqlReq.headers, "Sec-Fetch-Mode")).toBe("cors");
    expect(readHeader(gqlReq.headers, "X-ASBD-ID")).toBe("129477");
    expect(readHeader(gqlReq.headers, "X-FB-Friendly-Name")).toBe(
      "FriendingCometAllFriendsPaginationQuery"
    );
    const gqlBody = new URLSearchParams(String(gqlReq.data));
    expect(gqlBody.get("fb_api_caller_class")).toBe("RelayModern");
    expect(gqlBody.get("fb_api_req_friendly_name")).toBe(
      "FriendingCometAllFriendsPaginationQuery"
    );

    // 3. GraphQL batch attaches X-ASBD-ID without forcing fb_api_caller_class
    await client.httpClient.postForm(FB_ENDPOINTS.GRAPHQL_BATCH, {
      ...client.context.getBaseForm(),
      queries: JSON.stringify({ o0: { doc_id: "123", query_params: {} } }),
    });
    const batchReq = capturedRequests[2];
    expect(readHeader(batchReq.headers, "X-ASBD-ID")).toBe("129477");
    const batchBody = new URLSearchParams(String(batchReq.data));
    expect(batchBody.get("fb_api_caller_class")).toBeNull();

    // 4. markAsRead uses source:chat:web (never PagesManagerMessagesInterface)
    await client.markAsRead("61572936452212", true);
    const readReq = capturedRequests[3];
    const readBody = new URLSearchParams(String(readReq.data));
    expect(readBody.get("source")).toBe("source:chat:web");
    expect(String(readReq.data)).not.toContain("PagesManagerMessagesInterface");

    await client.destroy();
  });

  it("uses activeBaseUrl during MQTT onVerifySession and propagates client deviceId", async () => {
    const client = new FcaClient({
      deviceId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      autoReconnect: false,
    });
    client.context.userId = "100027295904383";
    client.context.irisSeqId = "42";
    client.context.activeBaseUrl = "https://web.facebook.com";

    await client.startListening();
    const connectPayload = JSON.parse(String(capturedMqttOpts[0].username)) as { d: string };
    expect(connectPayload.d).toBe("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");

    const getSpy = vi.spyOn(client.httpClient, "get").mockResolvedValue({ data: "" } as never);
    await client.context.mqttTransport?.handleConnectionClose();
    await client.context.mqttTransport?.handleConnectionClose();
    await client.context.mqttTransport?.handleConnectionClose();

    expect(getSpy).toHaveBeenCalledWith(
      "https://web.facebook.com/",
      undefined,
      expect.objectContaining({
        headers: expect.objectContaining({ "Sec-Fetch-Mode": "navigate" }),
      })
    );
    await client.destroy();
  });

  it("preserves __Host- and hostOnly cookies in CookieVault", async () => {
    const vault = new CookieVault({ debounceMs: 10 });
    await vault.importAppState([
      { key: "c_user", value: "100027295904383", domain: ".facebook.com", path: "/" },
      {
        name: "__Host-fb_csrf",
        value: "host_token_123",
        domain: "www.facebook.com",
        path: "/",
        hostOnly: true,
        secure: true,
      },
      {
        name: "m_pixel_ratio",
        value: "2",
        domain: "web.facebook.com",
        path: "/",
        hostOnly: true,
      },
    ]);

    const wwwHeader = await vault.getCookieHeader("https://www.facebook.com/");
    expect(wwwHeader).toContain("c_user=100027295904383");
    expect(wwwHeader).toContain("__Host-fb_csrf=host_token_123");

    const webHeader = await vault.getCookieHeader("https://web.facebook.com/");
    expect(webHeader).toContain("m_pixel_ratio=2");
    expect(webHeader).not.toContain("__Host-fb_csrf");

    vault.clearTimers();
  });
});
