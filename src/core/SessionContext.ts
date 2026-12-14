import type { Logger } from "../logger/Logger";
import type { ProtocolRegistry } from "../protocol/docIds";
import type { MqttTransport } from "../realtime/MqttTransport";
import type { TimerRegistry } from "../realtime/TimerRegistry";
import type { BrowserProfile } from "../transport/BrowserProfile";
import type { CookieVault } from "../transport/CookieVault";
import type { HttpClient } from "../transport/HttpClient";

/**
 * Isolated per-instance session context. Replaces all global/module-level state.
 */
export class SessionContext {
  public userId = "";
  public pageId?: string;
  public fbDtsg = "";
  public jazoest = "";
  public irisSeqId?: string;
  public mqttEndpoint?: string;
  public region?: string;
  public activeBaseUrl?: string;
  public revision = 1;
  private reqCounter = 1;

  public readonly cookieVault: CookieVault;
  public readonly browserProfile: BrowserProfile;
  public readonly httpClient: HttpClient;
  public readonly protocol: ProtocolRegistry;
  public readonly timerRegistry: TimerRegistry;
  public readonly logger: Logger;
  public mqttTransport?: MqttTransport;

  constructor(params: {
    cookieVault: CookieVault;
    browserProfile: BrowserProfile;
    httpClient: HttpClient;
    protocol: ProtocolRegistry;
    timerRegistry: TimerRegistry;
    logger: Logger;
    pageId?: string;
  }) {
    this.cookieVault = params.cookieVault;
    this.browserProfile = params.browserProfile;
    this.httpClient = params.httpClient;
    this.protocol = params.protocol;
    this.timerRegistry = params.timerRegistry;
    this.logger = params.logger;
    this.pageId = params.pageId;
  }

  public getBaseForm(): Record<string, string | number> {
    const reqId = (this.reqCounter++).toString(36);
    return {
      __user: this.pageId ?? this.userId,
      __a: 1,
      __req: reqId,
      __rev: this.revision,
      fb_dtsg: this.fbDtsg,
      jazoest: this.jazoest,
    };
  }

  public generateOfflineThreadingId(): string {
    const now = BigInt(Date.now());
    const rand = BigInt(Math.floor(Math.random() * 0x3fffff));
    return ((now << 22n) | rand).toString();
  }
}
