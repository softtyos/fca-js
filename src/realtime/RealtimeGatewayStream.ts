import { EventEmitter } from "events";
import WebSocket from "ws";
import { HttpsProxyAgent } from "https-proxy-agent";
import type { Logger } from "../logger/Logger";
import { defaultLogger } from "../logger/Logger";
import { FB_ENDPOINTS } from "../protocol/endpoints";
import type { BrowserProfile } from "../transport/BrowserProfile";
import type { CookieVault } from "../transport/CookieVault";

export interface RealtimeGatewayOptions {
  cookieVault: CookieVault;
  browserProfile: BrowserProfile;
  proxy?: string;
  logger?: Logger;
}

/**
 * Lightweight optional WebSocket client for Facebook's Realtime Gateway (`/ws/realtime`).
 * Uses `ws` + `HttpsProxyAgent` instead of `undici`.
 */
export class RealtimeGatewayStream extends EventEmitter {
  private readonly opts: RealtimeGatewayOptions;
  private readonly logger: Logger;
  private ws?: WebSocket;

  constructor(opts: RealtimeGatewayOptions) {
    super();
    this.opts = opts;
    this.logger = opts.logger ?? defaultLogger;
  }

  public async connect(endpoint: string = FB_ENDPOINTS.REALTIME_GATEWAY): Promise<void> {
    const cookieHeader = await this.opts.cookieVault.getCookieHeader(FB_ENDPOINTS.WWW_BASE);
    const urlObj = new URL(endpoint);

    const ws = new WebSocket(endpoint, {
      headers: {
        Cookie: cookieHeader,
        Origin: FB_ENDPOINTS.WWW_BASE,
        "User-Agent": this.opts.browserProfile.userAgent,
        "Accept-Language": this.opts.browserProfile.acceptLanguage,
        Host: urlObj.host,
      },
      agent: this.opts.proxy
        ? (new HttpsProxyAgent(this.opts.proxy) as unknown as WebSocket.ClientOptions["agent"])
        : undefined,
      handshakeTimeout: 15_000,
    });

    this.ws = ws;

    return new Promise<void>((resolve, reject) => {
      ws.once("open", () => {
        this.emit("open");
        resolve();
      });
      ws.once("error", (err) => {
        this.logger.warn("RealtimeGatewayStream error", { error: err.message });
        reject(err);
      });
      ws.on("message", (data) => {
        this.emit("message", data.toString("utf8"));
      });
      ws.on("close", (code, reason) => {
        this.emit("close", code, reason.toString("utf8"));
      });
    });
  }

  public send(payload: string | Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
  }

  public destroy(): void {
    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {
        // Ignore
      }
      this.ws = undefined;
    }
    this.removeAllListeners();
  }
}
