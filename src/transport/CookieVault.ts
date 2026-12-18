import { Cookie, CookieJar } from "tough-cookie";
import { ValidationError } from "../errors/FcaError";
import type { AppStateCookie, AppStateInput, BrowserExportCookie } from "../types/auth";

const CORE_SESSION_COOKIES = new Set([
  "c_user",
  "i_user",
  "xs",
  "fr",
  "datr",
  "sb",
  "presence",
  "wd",
]);

const SYNC_DOMAINS = [
  { url: "https://www.facebook.com", domain: ".facebook.com" },
  { url: "https://www.messenger.com", domain: ".messenger.com" },
] as const;

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function normalizeExpires(raw: string | number | null | undefined): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Handle both seconds (Cookie-Editor expirationDate) and milliseconds
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toUTCString();
  }
  if (typeof raw === "string" && raw.trim().length > 0 && raw !== "Infinity") {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toUTCString();
    }
  }
  return new Date(Date.now() + ONE_YEAR_MS).toUTCString();
}

export type CookiesChangedHandler = (appState: AppStateCookie[]) => void;

/**
 * Isolated per-instance cookie store backed by tough-cookie CookieJar.
 * Synchronizes core session cookies across .facebook.com and .messenger.com.
 */
export class CookieVault {
  private readonly jar: CookieJar;
  private onCookiesChanged?: CookiesChangedHandler;
  private debounceTimer?: ReturnType<typeof setTimeout>;
  private readonly debounceMs: number;

  constructor(options?: { onCookiesChanged?: CookiesChangedHandler; debounceMs?: number }) {
    this.jar = new CookieJar();
    this.onCookiesChanged = options?.onCookiesChanged;
    this.debounceMs = options?.debounceMs ?? 50;
  }

  public setOnCookiesChanged(handler?: CookiesChangedHandler): void {
    this.onCookiesChanged = handler;
  }

  public clearTimers(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
  }

  public async importAppState(input: AppStateInput): Promise<void> {
    let rawList: Array<AppStateCookie | BrowserExportCookie>;

    if (typeof input === "string") {
      try {
        const parsed = JSON.parse(input);
        if (Array.isArray(parsed)) {
          rawList = parsed;
        } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { cookies?: unknown }).cookies)) {
          rawList = (parsed as { cookies: Array<AppStateCookie | BrowserExportCookie> }).cookies;
        } else {
          throw new ValidationError("appState JSON string must be an array of cookies");
        }
      } catch (err) {
        if (err instanceof ValidationError) throw err;
        throw new ValidationError("Invalid appState JSON string", { cause: err });
      }
    } else if (Array.isArray(input)) {
      rawList = input;
    } else {
      throw new ValidationError("appState must be an array of cookies or a JSON string");
    }

    // Flatten wrapper objects like [{ url: "https://...", cookies: [...] }]
    const flattened: Array<AppStateCookie | BrowserExportCookie> = [];
    for (const entry of rawList) {
      if (entry && typeof entry === "object" && "cookies" in entry && Array.isArray((entry as { cookies?: unknown }).cookies)) {
        for (const c of (entry as { cookies: Array<AppStateCookie | BrowserExportCookie> }).cookies) {
          flattened.push(c);
        }
      } else {
        flattened.push(entry);
      }
    }
    rawList = flattened;

    if (rawList.length === 0) {
      throw new ValidationError("appState cannot be empty");
    }

    for (const item of rawList) {
      const key = "key" in item && item.key ? item.key : "name" in item ? item.name : "";
      if (!key || typeof item.value !== "string") continue;

      const isHostPrefix = key.startsWith("__Host-");
      const isHostOnly = isHostPrefix || item.hostOnly === true;
      const path = isHostPrefix ? "/" : item.path || "/";
      const expiresUtc = normalizeExpires(
        "expirationDate" in item && item.expirationDate !== undefined
          ? item.expirationDate
          : item.expires
      );
      const secure = isHostPrefix ? true : (item.secure ?? true);
      const httpOnly = item.httpOnly ?? false;

      const baseDomain = item.domain || ".facebook.com";
      const cleanHost = baseDomain.replace(/^\./, "");
      const cookieParts = [`${key}=${item.value}`];
      if (!isHostOnly) {
        cookieParts.push(`Domain=${baseDomain.startsWith(".") ? baseDomain : `.${baseDomain}`}`);
      }
      cookieParts.push(`Path=${path}`, `Expires=${expiresUtc}`);
      if (secure) cookieParts.push("Secure");
      if (httpOnly) cookieParts.push("HttpOnly");
      const cookieStr = cookieParts.join("; ");

      let targetUrl: string;
      if (isHostOnly && cleanHost !== "facebook.com" && cleanHost !== "messenger.com") {
        targetUrl = `https://${cleanHost}`;
      } else {
        targetUrl = baseDomain.includes("messenger.com")
          ? "https://www.messenger.com"
          : "https://www.facebook.com";
      }

      await this.jar.setCookie(cookieStr, targetUrl, { ignoreError: true });

      // Sync core session cookies to both .facebook.com and .messenger.com
      if (CORE_SESSION_COOKIES.has(key)) {
        for (const target of SYNC_DOMAINS) {
          const syncedStr = [
            `${key}=${item.value}`,
            `Domain=${target.domain}`,
            `Path=${path}`,
            `Expires=${expiresUtc}`,
            secure ? "Secure" : "",
            httpOnly ? "HttpOnly" : "",
          ]
            .filter(Boolean)
            .join("; ");
          await this.jar.setCookie(syncedStr, target.url, { ignoreError: true });
        }
      }
    }
  }

  public async getCookieHeader(url: string): Promise<string> {
    return this.jar.getCookieString(url);
  }

  public async getCookieValue(name: string, url = "https://www.facebook.com"): Promise<string | undefined> {
    const cookies = await this.jar.getCookies(url);
    const found = cookies.find((c) => c.key === name);
    return found?.value;
  }

  public async setCookiesFromHeader(
    setCookieHeader: string | string[] | undefined,
    url: string
  ): Promise<boolean> {
    if (!setCookieHeader) return false;
    const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    let coreChanged = false;

    for (const raw of headers) {
      const parsed = Cookie.parse(raw);
      if (!parsed) continue;

      await this.jar.setCookie(parsed, url, { ignoreError: true });

      if (CORE_SESSION_COOKIES.has(parsed.key)) {
        coreChanged = true;
        // Mirror core cookie to the sibling domain as well
        for (const target of SYNC_DOMAINS) {
          const cloned = parsed.clone();
          if (!cloned) continue;
          cloned.domain = target.domain.replace(/^\./, "");
          cloned.hostOnly = false;
          await this.jar.setCookie(cloned, target.url, { ignoreError: true });
        }
      }
    }

    if (coreChanged && this.onCookiesChanged) {
      this.scheduleCookiesChanged();
    }

    return coreChanged;
  }

  private scheduleCookiesChanged(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined;
      void this.exportAppState().then((snapshot) => {
        this.onCookiesChanged?.(snapshot);
      });
    }, this.debounceMs);
  }

  public async exportAppState(): Promise<AppStateCookie[]> {
    const seen = new Set<string>();
    const results: AppStateCookie[] = [];

    for (const target of SYNC_DOMAINS) {
      const cookies = await this.jar.getCookies(target.url);
      for (const c of cookies) {
        const domain = c.domain ? (c.domain.startsWith(".") ? c.domain : `.${c.domain}`) : target.domain;
        const dedupeKey = `${c.key}|${domain}|${c.path || "/"}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        results.push({
          key: c.key,
          value: c.value,
          domain,
          path: c.path || "/",
          hostOnly: c.hostOnly ?? false,
          httpOnly: c.httpOnly ?? false,
          secure: c.secure ?? true,
          creation: c.creation instanceof Date ? c.creation.toISOString() : undefined,
          lastAccessed: c.lastAccessed instanceof Date ? c.lastAccessed.toISOString() : undefined,
          expires:
            c.expires && c.expires !== "Infinity"
              ? c.expires.toUTCString()
              : null,
        });
      }
    }

    return results;
  }
}
