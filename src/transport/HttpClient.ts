import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from "axios";
import FormData from "form-data";
import { FcaError } from "../errors/FcaError";
import { classifyHtmlResponse, classifyNetworkError } from "../errors/errorClassifier";
import type { Logger } from "../logger/Logger";
import { defaultLogger } from "../logger/Logger";
import type { ProtocolRegistry } from "../protocol/docIds";
import { BrowserProfile } from "./BrowserProfile";
import { CookieVault } from "./CookieVault";
import { createProxyAgents } from "./proxyAgentFactory";

export interface HttpClientOptions {
  cookieVault: CookieVault;
  browserProfile: BrowserProfile;
  protocol?: ProtocolRegistry;
  proxy?: string;
  timeoutMs?: number;
  maxRetries?: number;
  minRequestIntervalMs?: number;
  requestJitterMs?: number;
  logger?: Logger;
  onFatalError?: (err: FcaError) => void;
}

const RETRYABLE_CODES = new Set(["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "EPIPE", "ENOTFOUND"]);
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function isRetryableError(err: unknown): boolean {
  if (err instanceof FcaError) {
    return !err.isFatal && err.code === "NETWORK_ERROR";
  }
  const anyErr = err as { code?: string; response?: { status?: number } };
  if (anyErr?.code && RETRYABLE_CODES.has(anyErr.code)) return true;
  if (anyErr?.response?.status && RETRYABLE_STATUSES.has(anyErr.response.status)) return true;
  return false;
}

interface HeaderAccessor {
  get?: (name: string) => unknown;
  set?: (name: string, value: string) => void;
  [key: string]: unknown;
}

function getHeaderValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const h = headers as HeaderAccessor;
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

function setHeaderIfMissing(headers: unknown, name: string, value: string): void {
  if (!headers || typeof headers !== "object") return;
  const existing = getHeaderValue(headers, name);
  if (existing !== undefined && existing !== "") return;
  const h = headers as HeaderAccessor;
  if (typeof h.set === "function") {
    h.set(name, value);
    return;
  }
  h[name] = value;
}

/**
 * Per-instance HTTP client with strict CookieVault isolation and HttpsProxyAgent support.
 * Disables Axios's buggy built-in proxy config (`proxy: false`).
 */
export class HttpClient {
  private readonly axiosInstance: AxiosInstance;
  private readonly cookieVault: CookieVault;
  private readonly browserProfile: BrowserProfile;
  private readonly protocol?: ProtocolRegistry;
  private readonly maxRetries: number;
  private readonly minRequestIntervalMs: number;
  private readonly requestJitterMs: number;
  private lastRequestAt = 0;
  private pacingQueue: Promise<void> = Promise.resolve();
  private readonly logger: Logger;
  private readonly onFatalError?: (err: FcaError) => void;
  public readonly proxyUrl?: string;

  constructor(options: HttpClientOptions) {
    this.cookieVault = options.cookieVault;
    this.browserProfile = options.browserProfile;
    this.protocol = options.protocol;
    this.proxyUrl = options.proxy;
    this.maxRetries = options.maxRetries ?? 3;
    this.minRequestIntervalMs = Math.max(0, options.minRequestIntervalMs ?? 0);
    this.requestJitterMs = Math.max(0, options.requestJitterMs ?? 0);
    this.logger = options.logger ?? defaultLogger;
    this.onFatalError = options.onFatalError;

    const proxyAgents = createProxyAgents(options.proxy);
    this.proxyUrl = proxyAgents?.normalizedUrl ?? options.proxy;

    this.axiosInstance = axios.create({
      timeout: options.timeoutMs ?? 30_000,
      maxRedirects: 5,
      proxy: false,
      httpsAgent: proxyAgents?.httpsAgent,
      httpAgent: proxyAgents?.httpAgent,
      validateStatus: (status) => status >= 200 && status < 400,
    });

    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    this.axiosInstance.interceptors.request.use(async (config) => {
      const url = config.url ?? "https://www.facebook.com";
      const cookieHeader = await this.cookieVault.getCookieHeader(url);
      const baseHeaders = this.browserProfile.getBaseHeaders(url);

      config.headers = config.headers ?? {};
      const method = (config.method ?? "get").toUpperCase();
      const secFetchMode = getHeaderValue(config.headers, "Sec-Fetch-Mode")?.toLowerCase();
      const secFetchSite = getHeaderValue(config.headers, "Sec-Fetch-Site")?.toLowerCase();
      const skipOrigin = method === "GET" || method === "HEAD" || secFetchMode === "navigate";
      const skipReferer = secFetchMode === "navigate" && secFetchSite === "none";

      for (const [k, v] of Object.entries(baseHeaders)) {
        const lower = k.toLowerCase();
        if (lower === "origin" && skipOrigin) continue;
        if (lower === "referer" && skipReferer) continue;
        setHeaderIfMissing(config.headers, k, v);
      }
      if (cookieHeader) {
        if (typeof (config.headers as HeaderAccessor).set === "function") {
          (config.headers as HeaderAccessor).set?.("Cookie", cookieHeader);
        } else {
          (config.headers as Record<string, unknown>)["Cookie"] = cookieHeader;
        }
      }
      return config;
    });

    this.axiosInstance.interceptors.response.use(async (response) => {
      const setCookie = response.headers["set-cookie"];
      const responseUrl =
        (response.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl ??
        response.config.url ??
        "https://www.facebook.com";

      if (setCookie) {
        await this.cookieVault.setCookiesFromHeader(setCookie, responseUrl);
      }

      if (typeof response.data === "string") {
        const htmlErr = classifyHtmlResponse({
          url: responseUrl,
          status: response.status,
          body: response.data,
          headers: response.headers as Record<string, unknown>,
        });
        if (htmlErr) {
          if (htmlErr.isFatal) {
            this.onFatalError?.(htmlErr);
          }
          throw htmlErr;
        }
      }

      return response;
    });
  }

  private async waitForPacingSlot(): Promise<void> {
    if (this.minRequestIntervalMs <= 0 && this.requestJitterMs <= 0) return;
    const prev = this.pacingQueue;
    let release!: () => void;
    this.pacingQueue = new Promise<void>((r) => {
      release = r;
    });
    await prev;
    try {
      const jitter =
        this.requestJitterMs > 0 ? Math.floor(Math.random() * (this.requestJitterMs + 1)) : 0;
      const targetInterval = this.minRequestIntervalMs + jitter;
      const elapsed = Date.now() - this.lastRequestAt;
      if (this.lastRequestAt > 0 && elapsed < targetInterval) {
        await new Promise((r) => setTimeout(r, targetInterval - elapsed));
      }
      this.lastRequestAt = Date.now();
    } finally {
      release();
    }
  }

  private async requestWithRetry<T>(fn: () => Promise<AxiosResponse<T>>): Promise<AxiosResponse<T>> {
    await this.waitForPacingSlot();
    let attempt = 0;
    while (true) {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof FcaError && err.isFatal) {
          throw err;
        }
        attempt++;
        if (attempt > this.maxRetries || !isRetryableError(err)) {
          throw classifyNetworkError(err);
        }
        const backoffMs = Math.min(1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250), 8000);
        this.logger.warn("Transient HTTP error, retrying", { attempt, backoffMs });
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  public async get<T = string>(
    url: string,
    params?: Record<string, unknown>,
    config?: AxiosRequestConfig
  ): Promise<AxiosResponse<T>> {
    return this.requestWithRetry(() =>
      this.axiosInstance.get<T>(url, {
        ...config,
        params,
      })
    );
  }

  public async postForm<T = string>(
    url: string,
    form: Record<string, unknown>,
    config?: AxiosRequestConfig
  ): Promise<AxiosResponse<T>> {
    const payloadForm: Record<string, unknown> = { ...form };
    const extraHeaders: Record<string, string> = {};

    if (url.includes("/api/graphql")) {
      extraHeaders["X-ASBD-ID"] = "129477";
      if (!url.includes("/api/graphqlbatch") && payloadForm.doc_id !== undefined) {
        payloadForm.fb_api_caller_class = payloadForm.fb_api_caller_class ?? "RelayModern";
        const existingFriendly =
          typeof payloadForm.fb_api_req_friendly_name === "string" &&
          payloadForm.fb_api_req_friendly_name.trim().length > 0
            ? payloadForm.fb_api_req_friendly_name.trim()
            : undefined;
        const resolvedFriendly =
          existingFriendly ?? this.protocol?.getFriendlyName(String(payloadForm.doc_id));
        if (resolvedFriendly) {
          payloadForm.fb_api_req_friendly_name = resolvedFriendly;
          extraHeaders["X-FB-Friendly-Name"] = resolvedFriendly;
        }
      }
    }

    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(payloadForm)) {
      if (v === undefined || v === null) continue;
      body.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }

    const mergedHeaders: Record<string, string> = {
      ...(config?.headers as Record<string, string> | undefined),
    };
    setHeaderIfMissing(mergedHeaders, "Content-Type", "application/x-www-form-urlencoded");
    for (const [k, v] of Object.entries(extraHeaders)) {
      setHeaderIfMissing(mergedHeaders, k, v);
    }

    return this.requestWithRetry(() =>
      this.axiosInstance.post<T>(url, body.toString(), {
        ...config,
        headers: mergedHeaders,
      })
    );
  }

  public async postMultipart<T = string>(
    url: string,
    formData: FormData,
    config?: AxiosRequestConfig
  ): Promise<AxiosResponse<T>> {
    return this.requestWithRetry(() =>
      this.axiosInstance.post<T>(url, formData, {
        ...config,
        headers: {
          ...formData.getHeaders(),
          ...(config?.headers as Record<string, string> | undefined),
        },
      })
    );
  }
}
