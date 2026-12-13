import type { Agent as HttpAgent } from "http";
import type { Agent as HttpsAgent } from "https";
import { HttpProxyAgent } from "http-proxy-agent";
import { HttpsProxyAgent } from "https-proxy-agent";
import { SocksProxyAgent } from "socks-proxy-agent";
import { ValidationError } from "../errors/FcaError";

export interface ProxyAgentPair {
  httpAgent: HttpAgent;
  httpsAgent: HttpsAgent;
  wsAgent: HttpAgent | HttpsAgent;
  normalizedUrl: string;
  protocol: "http" | "https" | "socks4" | "socks5";
}

/**
 * Normalizes common MMO proxy formats (`ip:port:user:pass` or `scheme://user:pass@ip:port`)
 * into a standard RFC URL and creates matching HTTP/HTTPS/WebSocket proxy agents.
 */
export function normalizeProxyUrl(rawProxy: string): string {
  const trimmed = rawProxy.trim();
  if (!trimmed) {
    throw new ValidationError("Proxy URL cannot be empty");
  }

  if (trimmed.includes("://")) {
    if (!/^(https?|socks4a?|socks5h?):\/\//i.test(trimmed)) {
      throw new ValidationError(`Unsupported proxy protocol in ${rawProxy}`);
    }
    return trimmed;
  }

  // Support shorthand `host:port:user:pass` or `host:port`
  const parts = trimmed.split(":");
  if (parts.length === 2 && /^\d+$/.test(parts[1])) {
    return `http://${parts[0]}:${parts[1]}`;
  }
  if (parts.length >= 4 && /^\d+$/.test(parts[1])) {
    const host = parts[0];
    const port = parts[1];
    const user = encodeURIComponent(parts[2]);
    const pass = encodeURIComponent(parts.slice(3).join(":"));
    return `http://${user}:${pass}@${host}:${port}`;
  }

  return `http://${trimmed}`;
}

export function createProxyAgents(rawProxy?: string): ProxyAgentPair | undefined {
  if (!rawProxy || !rawProxy.trim()) return undefined;

  const normalizedUrl = normalizeProxyUrl(rawProxy);
  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
  } catch (err) {
    throw new ValidationError(`Invalid proxy URL: ${rawProxy}`, { cause: err });
  }

  const scheme = parsed.protocol.replace(":", "").toLowerCase();

  if (scheme === "socks4" || scheme === "socks4a" || scheme === "socks5" || scheme === "socks5h") {
    const socksAgent = new SocksProxyAgent(normalizedUrl);
    return {
      httpAgent: socksAgent as unknown as HttpAgent,
      httpsAgent: socksAgent as unknown as HttpsAgent,
      wsAgent: socksAgent as unknown as HttpsAgent,
      normalizedUrl,
      protocol: scheme.startsWith("socks4") ? "socks4" : "socks5",
    };
  }

  if (scheme === "http" || scheme === "https") {
    const httpAgent = new HttpProxyAgent(normalizedUrl);
    const httpsAgent = new HttpsProxyAgent(normalizedUrl);
    return {
      httpAgent: httpAgent as unknown as HttpAgent,
      httpsAgent: httpsAgent as unknown as HttpsAgent,
      wsAgent: httpsAgent as unknown as HttpsAgent,
      normalizedUrl,
      protocol: scheme,
    };
  }

  throw new ValidationError(`Unsupported proxy protocol "${scheme}" in ${rawProxy}`);
}
