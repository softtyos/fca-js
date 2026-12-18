import { createHash, randomUUID } from "crypto";
import { EventEmitter } from "events";
import mqtt, { MqttClient } from "mqtt";
import WebSocket from "ws";
import { FcaError, MqttDisconnectedError } from "../errors/FcaError";
import { createProxyAgents } from "../transport/proxyAgentFactory";
import type { Logger } from "../logger/Logger";
import { defaultLogger } from "../logger/Logger";
import { FB_ENDPOINTS } from "../protocol/endpoints";
import { MQTT_CONSTANTS, LIGHTSPEED_CONSTANTS } from "../protocol/docIds";
import { parseMessageDelta } from "../protocol/parsers/messageDeltaParser";
import type { BrowserProfile } from "../transport/BrowserProfile";
import type { CookieVault } from "../transport/CookieVault";
import type { ConnectionState } from "../types/client";
import type { FcaEvent, PresenceEvent, TypingEvent } from "../types/events";
import { DedupeCache } from "./DedupeCache";
import { TimerRegistry } from "./TimerRegistry";

export interface MqttTransportOptions {
  userId: string;
  deviceId?: string;
  endpoint?: string;
  region?: string;
  irisSeqId?: string;
  cookieVault: CookieVault;
  browserProfile: BrowserProfile;
  timerRegistry: TimerRegistry;
  dedupeCache: DedupeCache;
  proxy?: string;
  keepAliveSec?: number;
  autoReconnect?: boolean;
  selfListen?: boolean;
  listenEvents?: boolean;
  requestTimeoutMs?: number;
  mqttAppId?: string;
  mqttCapabilities?: number;
  mqttEndpointCapabilities?: number;
  lightspeedVersionId?: string;
  onVerifySession?: () => Promise<void>;
  logger?: Logger;
}

interface PendingRequest {
  resolve: (payload: unknown) => void;
  reject: (err: Error) => void;
  timeoutHandle?: ReturnType<typeof setTimeout>;
}

const MQTT_TOPICS = [
  "/legacy_web",
  "/webrtc",
  "/rtc_multi",
  "/onevc",
  "/br_sr",
  "/sr_res",
  "/t_ms",
  "/thread_typing",
  "/orca_typing_notifications",
  "/notify_disconnect",
  "/orca_presence",
  "/inbox",
  "/mercury",
  "/messaging_events",
  "/orca_message_notifications",
  "/pp",
  "/webrtc_response",
  "/ls_resp",
] as const;

/**
 * Isolated per-instance Facebook MQTT-over-WebSocket transport.
 * Uses `ws` + `WebSocket.createWebSocketStream` + `HttpsProxyAgent` (no websocket-stream, no undici).
 */
export class MqttTransport extends EventEmitter {
  private readonly opts: MqttTransportOptions;
  private readonly logger: Logger;
  private readonly pendingRequests = new Map<number, PendingRequest>();
  private client?: MqttClient;
  private ws?: WebSocket;
  private state: ConnectionState = "idle";
  private reconnectAttempts = 0;
  private closeTimestamps: number[] = [];
  private fatalStopped = false;
  private destroyed = false;
  private reqCounter = 1;
  private irisSeqId?: string;
  private resolvedDeviceId?: string;

  private static readonly CLOSE_WINDOW_MS = 2 * 60 * 1000;
  private static readonly MAX_CONSECUTIVE_CLOSES = 3;

  constructor(opts: MqttTransportOptions) {
    super();
    this.opts = opts;
    this.logger = opts.logger ?? defaultLogger;
    this.irisSeqId = opts.irisSeqId;
  }

  public get connectionState(): ConnectionState {
    return this.state;
  }

  public get pendingCount(): number {
    return this.pendingRequests.size;
  }

  private setState(next: ConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.emit("state", next);
  }

  private resolveDeviceId(datr?: string): string {
    const explicit = this.opts.deviceId?.trim();
    if (explicit) {
      this.resolvedDeviceId = explicit;
      return explicit;
    }
    if (this.resolvedDeviceId) {
      return this.resolvedDeviceId;
    }
    if (this.opts.userId && datr) {
      const hash = createHash("sha256")
        .update(`fb-web-device:${this.opts.userId}:${datr}`)
        .digest();
      const bytes = Uint8Array.from(hash.subarray(0, 16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Buffer.from(bytes).toString("hex");
      this.resolvedDeviceId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
      return this.resolvedDeviceId;
    }
    this.resolvedDeviceId = randomUUID();
    return this.resolvedDeviceId;
  }

  public async connect(): Promise<void> {
    if (this.destroyed || this.fatalStopped) return;
    this.setState(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");

    const sessionId = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER) + 1;
    const baseEndpoint = this.opts.endpoint ?? FB_ENDPOINTS.MQTT_DEFAULT_HOST;
    const urlObj = new URL(baseEndpoint);
    urlObj.searchParams.set("sid", String(sessionId));
    if (this.opts.region && !urlObj.searchParams.has("region")) {
      urlObj.searchParams.set("region", this.opts.region);
    }
    const endpoint = urlObj.toString();

    const cookieHeader = await this.opts.cookieVault.getCookieHeader(FB_ENDPOINTS.WWW_BASE);
    const datr = await this.opts.cookieVault.getCookieValue("datr", FB_ENDPOINTS.WWW_BASE);
    const deviceId = this.resolveDeviceId(datr);
    const proxyAgents = createProxyAgents(this.opts.proxy);
    const wsOptions: WebSocket.ClientOptions = {
      headers: {
        Cookie: cookieHeader,
        Origin: FB_ENDPOINTS.WWW_BASE,
        "User-Agent": this.opts.browserProfile.userAgent,
        "Accept-Language": this.opts.browserProfile.acceptLanguage,
        Referer: `${FB_ENDPOINTS.WWW_BASE}/`,
        Host: urlObj.host,
      },
      agent: proxyAgents?.wsAgent as WebSocket.ClientOptions["agent"],
      handshakeTimeout: 15_000,
    };

    const usernamePayload = {
      u: this.opts.userId,
      s: sessionId,
      chat_on: true,
      fg: false,
      d: deviceId,
      ct: "websocket",
      aid: this.opts.mqttAppId ?? MQTT_CONSTANTS.MQTT_APP_ID,
      mqtt_sid: "",
      cp: this.opts.mqttCapabilities ?? MQTT_CONSTANTS.MQTT_CAPABILITIES,
      ecp: this.opts.mqttEndpointCapabilities ?? MQTT_CONSTANTS.MQTT_ENDPOINT_CAPABILITIES,
      st: [],
      pm: [],
      dc: "",
      no_auto_fg: true,
      gas: null,
      pack: [],
      a: this.opts.browserProfile.userAgent,
    };

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const client = new mqtt.MqttClient(
        () => {
          const ws = new WebSocket(endpoint, wsOptions);
          this.ws = ws;
          return WebSocket.createWebSocketStream(ws, { objectMode: false });
        },
        {
          protocolId: "MQIsdp",
          protocolVersion: 3,
          clientId: "mqttwsclient",
          clean: true,
          keepalive: this.opts.keepAliveSec ?? 60,
          username: JSON.stringify(usernamePayload),
          reconnectPeriod: 0,
        }
      );

      this.client = client;

      client.on("connect", () => {
        this.reconnectAttempts = 0;
        this.setState("connected");

        for (const topic of MQTT_TOPICS) {
          client.subscribe(topic);
        }

        const queuePayload = {
          sync_api_version: 10,
          max_deltas_able_to_process: 1000,
          delta_batch_size: 500,
          encoding: "JSON",
          entity_fbid: this.opts.userId,
          device_params: null,
          ...(this.irisSeqId ? { initial_titan_sequence_id: this.irisSeqId } : {}),
        };
        client.publish("/messenger_sync_create_queue", JSON.stringify(queuePayload), { qos: 0 });
        client.publish(
          "/ls_app_settings",
          JSON.stringify({
            ls_fdid: "",
            ls_sv: this.opts.lightspeedVersionId ?? LIGHTSPEED_CONSTANTS.VERSION_ID,
          }),
          { qos: 0 }
        );
        client.publish(
          "/ls_foreground_state",
          JSON.stringify({
            inForegroundApp: true,
            inForegroundDevice: true,
            keepAliveTimeout: this.opts.keepAliveSec ?? 60,
          }),
          { qos: 0 }
        );

        if (!settled) {
          settled = true;
          resolve();
        }
      });

      client.on("message", (topic, payload) => {
        this.handleIncomingPacket(topic, payload);
      });

      client.on("error", (err) => {
        this.logger.warn("MQTT transport error", { error: err.message });
        if (!settled) {
          settled = true;
          reject(new MqttDisconnectedError(err.message, { cause: err }));
        }
      });

      client.on("close", () => {
        void this.handleConnectionClose();
      });
    });
  }

  public async handleConnectionClose(): Promise<void> {
    this.rejectAllPending("MQTT connection closed");
    if (this.destroyed || this.fatalStopped) {
      this.setState(this.destroyed ? "destroyed" : "disconnected");
      return;
    }

    this.setState("disconnected");

    const now = Date.now();
    this.closeTimestamps = this.closeTimestamps.filter(
      (ts) => now - ts <= MqttTransport.CLOSE_WINDOW_MS
    );
    this.closeTimestamps.push(now);

    if (
      this.closeTimestamps.length >= MqttTransport.MAX_CONSECUTIVE_CLOSES &&
      this.opts.onVerifySession
    ) {
      this.closeTimestamps = [];
      try {
        await this.opts.onVerifySession();
      } catch (err) {
        if (err instanceof FcaError && err.isFatal) {
          this.stopOnFatalError();
          this.emit("fatal", err);
          return;
        }
      }
    }

    if (!this.destroyed && !this.fatalStopped && this.opts.autoReconnect !== false) {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.fatalStopped) return;
    this.reconnectAttempts++;
    const baseDelay = Math.min(1000 * 2 ** Math.min(this.reconnectAttempts - 1, 5), 30_000);
    const jitter = Math.floor(Math.random() * 1000);
    const delayMs = baseDelay + jitter;
    this.logger.info("Scheduling MQTT reconnect", { attempt: this.reconnectAttempts, delayMs });
    this.opts.timerRegistry.setTimeout(() => {
      if (!this.destroyed && !this.fatalStopped) {
        void this.connect().catch((err) => {
          this.logger.warn("MQTT reconnect failed", { error: String(err) });
          this.scheduleReconnect();
        });
      }
    }, delayMs);
  }

  private handleIncomingPacket(topic: string, rawPayload: Buffer): void {
    try {
      const text = rawPayload.toString("utf8");
      if (!text) return;

      if (topic === "/ls_resp") {
        const parsed = JSON.parse(text) as { request_id?: number; payload?: unknown };
        if (typeof parsed.request_id === "number") {
          const pending = this.pendingRequests.get(parsed.request_id);
          if (pending) {
            this.opts.timerRegistry.clearTimeout(pending.timeoutHandle);
            this.pendingRequests.delete(parsed.request_id);
            pending.resolve(parsed.payload ?? parsed);
          }
        }
        return;
      }

      if (topic === "/t_ms") {
        const parsed = JSON.parse(text) as {
          lastIssuedSeqId?: string | number;
          firstDeltaSeqId?: string | number;
          deltas?: unknown[];
        };
        if (parsed.lastIssuedSeqId) {
          this.irisSeqId = String(parsed.lastIssuedSeqId);
        } else if (parsed.firstDeltaSeqId && Array.isArray(parsed.deltas)) {
          this.irisSeqId = String(Number(parsed.firstDeltaSeqId) + parsed.deltas.length - 1);
        }
        if (Array.isArray(parsed.deltas)) {
          for (const delta of parsed.deltas) {
            const event = parseMessageDelta(delta);
            if (!event) continue;
            this.dispatchEvent(event);
          }
        }
        return;
      }

      if (topic === "/thread_typing" || topic === "/orca_typing_notifications") {
        const parsed = JSON.parse(text) as {
          state?: number;
          sender_fbid?: string | number;
          thread?: string | number;
          from_mobile?: boolean;
        };
        const typEvent: TypingEvent = {
          type: "typ",
          isTyping: Boolean(parsed.state),
          from: String(parsed.sender_fbid ?? ""),
          threadID: String(parsed.thread ?? parsed.sender_fbid ?? ""),
          fromMobile: parsed.from_mobile,
        };
        this.emit("event", typEvent);
        return;
      }

      if (topic === "/orca_presence") {
        const parsed = JSON.parse(text) as { list?: Array<{ u?: string | number; l?: number; p?: number }> };
        if (Array.isArray(parsed.list)) {
          for (const item of parsed.list) {
            const presenceEvent: PresenceEvent = {
              type: "presence",
              userID: String(item.u ?? ""),
              timestamp: item.l ?? Date.now(),
              statuses: item.p ?? 0,
            };
            this.emit("event", presenceEvent);
          }
        }
      }
    } catch (err) {
      this.logger.debug("Failed to parse MQTT packet", { topic, error: String(err) });
    }
  }

  private dispatchEvent(event: FcaEvent): void {
    if (event.type === "message" || event.type === "message_reply") {
      if (!this.opts.selfListen && event.senderID === this.opts.userId) {
        return;
      }
      const dedupeKey = event.messageID || event.offlineThreadingId || "";
      if (dedupeKey && this.opts.dedupeCache.hasOrAdd(dedupeKey)) {
        return;
      }
    }
    if (event.type === "event" && this.opts.listenEvents === false) {
      return;
    }
    this.emit("event", event);
  }

  /**
   * Publishes a Lightspeed `/ls_req` task and awaits the matching `/ls_resp` with bounded timeout.
   */
  public publishLightspeedRequest(
    payload: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<unknown> {
    if (!this.client || this.state !== "connected") {
      return Promise.reject(new MqttDisconnectedError("Cannot publish: MQTT is not connected"));
    }

    const requestId = this.reqCounter++;
    const effectiveTimeout = timeoutMs ?? this.opts.requestTimeoutMs ?? 15_000;
    const envelope = {
      app_id: payload.app_id,
      payload: typeof payload.payload === "string" ? payload.payload : JSON.stringify(payload.payload),
      request_id: requestId,
      type: payload.type ?? 3,
    };

    return new Promise((resolve, reject) => {
      const timeoutHandle = this.opts.timerRegistry.setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(
          new FcaError({
            code: "TIMEOUT_ERROR",
            message: `MQTT request ${requestId} timed out after ${effectiveTimeout}ms`,
          })
        );
      }, effectiveTimeout);

      this.pendingRequests.set(requestId, { resolve, reject, timeoutHandle });

      this.client?.publish("/ls_req", JSON.stringify(envelope), { qos: 1 }, (err) => {
        if (err) {
          this.opts.timerRegistry.clearTimeout(timeoutHandle);
          this.pendingRequests.delete(requestId);
          reject(new MqttDisconnectedError(err.message, { cause: err }));
        }
      });
    });
  }

  /**
   * Stops auto-reconnect permanently (e.g., on CheckpointError or SessionExpiredError).
   */
  public stopOnFatalError(): void {
    this.fatalStopped = true;
    this.disconnect();
  }

  public disconnect(): void {
    this.rejectAllPending("MQTT transport disconnected");
    if (this.client) {
      try {
        this.client.end(true);
      } catch {
        // Ignore close errors
      }
      this.client = undefined;
    }
    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {
        // Ignore terminate errors
      }
      this.ws = undefined;
    }
    if (!this.destroyed) {
      this.setState("disconnected");
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.fatalStopped = true;
    this.disconnect();
    this.setState("destroyed");
    this.removeAllListeners();
  }

  private rejectAllPending(reason: string): void {
    for (const [reqId, pending] of this.pendingRequests.entries()) {
      this.opts.timerRegistry.clearTimeout(pending.timeoutHandle);
      pending.reject(new MqttDisconnectedError(`${reason} (request ${reqId})`));
    }
    this.pendingRequests.clear();
  }
}
