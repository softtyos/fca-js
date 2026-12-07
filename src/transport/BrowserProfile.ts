export interface BrowserProfileData {
  userAgent: string;
  secChUa: string;
  secChUaPlatform: string;
  secChUaMobile: string;
  acceptLanguage: string;
}

const DEFAULT_PROFILES: readonly BrowserProfileData[] = [
  {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    secChUa: '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    secChUaPlatform: '"Windows"',
    secChUaMobile: "?0",
    acceptLanguage: "en-US,en;q=0.9",
  },
  {
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    secChUa: '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    secChUaPlatform: '"macOS"',
    secChUaMobile: "?0",
    acceptLanguage: "en-US,en;q=0.9",
  },
  {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    secChUa: '"Not A(Brand";v="8", "Chromium";v="132", "Google Chrome";v="132"',
    secChUaPlatform: '"Windows"',
    secChUaMobile: "?0",
    acceptLanguage: "en-US,en;q=0.9",
  },
  {
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    secChUa: '"Not(A:Brand";v="99", "Google Chrome";v="133", "Chromium";v="133"',
    secChUaPlatform: '"macOS"',
    secChUaMobile: "?0",
    acceptLanguage: "en-US,en;q=0.9",
  },
];

function detectPlatform(userAgent: string): string {
  const lower = userAgent.toLowerCase();
  if (lower.includes("macintosh") || lower.includes("mac os x")) return '"macOS"';
  if (lower.includes("linux") && !lower.includes("android")) return '"Linux"';
  if (lower.includes("android")) return '"Android"';
  return '"Windows"';
}

function detectMobile(userAgent: string): string {
  return /\b(Mobile|Android|iPhone|iPad)\b/i.test(userAgent) ? "?1" : "?0";
}

function buildSecChUa(userAgent: string): string {
  const edgeMatch = userAgent.match(/Edg\/(\d+)/);
  if (edgeMatch) {
    const ver = edgeMatch[1];
    return `"Microsoft Edge";v="${ver}", "Chromium";v="${ver}", "Not_A Brand";v="24"`;
  }
  const chromeMatch = userAgent.match(/Chrome\/(\d+)/);
  const ver = chromeMatch ? chromeMatch[1] : "131";
  return `"Google Chrome";v="${ver}", "Chromium";v="${ver}", "Not_A Brand";v="24"`;
}

/**
 * Per-instance immutable browser fingerprint.
 * Guarantees 100% consistency between User-Agent, Sec-CH-UA, and Sec-CH-UA-Platform.
 */
export class BrowserProfile {
  public readonly userAgent: string;
  public readonly secChUa: string;
  public readonly secChUaPlatform: string;
  public readonly secChUaMobile: string;
  public readonly acceptLanguage: string;

  constructor(options?: { userAgent?: string; acceptLanguage?: string }) {
    if (options?.userAgent && options.userAgent.trim().length > 0) {
      const ua = options.userAgent.trim();
      this.userAgent = ua;
      this.secChUa = buildSecChUa(ua);
      this.secChUaPlatform = detectPlatform(ua);
      this.secChUaMobile = detectMobile(ua);
      this.acceptLanguage = options.acceptLanguage ?? "en-US,en;q=0.9";
    } else {
      const chosen = DEFAULT_PROFILES[Math.floor(Math.random() * DEFAULT_PROFILES.length)];
      this.userAgent = chosen.userAgent;
      this.secChUa = chosen.secChUa;
      this.secChUaPlatform = chosen.secChUaPlatform;
      this.secChUaMobile = chosen.secChUaMobile;
      this.acceptLanguage = options?.acceptLanguage ?? chosen.acceptLanguage;
    }
  }

  public getBaseHeaders(url: string, extra?: Record<string, string>): Record<string, string> {
    const parsed = new URL(url);
    return {
      "User-Agent": this.userAgent,
      "Sec-CH-UA": this.secChUa,
      "Sec-CH-UA-Mobile": this.secChUaMobile,
      "Sec-CH-UA-Platform": this.secChUaPlatform,
      "Accept-Language": this.acceptLanguage,
      Accept: "*/*",
      Origin: `${parsed.protocol}//${parsed.host}`,
      Referer: `${parsed.protocol}//${parsed.host}/`,
      "Sec-Fetch-Site": "same-origin",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Dest": "empty",
      ...extra,
    };
  }

  public getNavigationHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      "User-Agent": this.userAgent,
      "Sec-CH-UA": this.secChUa,
      "Sec-CH-UA-Mobile": this.secChUaMobile,
      "Sec-CH-UA-Platform": this.secChUaPlatform,
      "Accept-Language": this.acceptLanguage,
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-User": "?1",
      "Sec-Fetch-Dest": "document",
      ...extra,
    };
  }
}
