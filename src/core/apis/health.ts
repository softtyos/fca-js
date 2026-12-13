import axios from "axios";
import { createProxyAgents } from "../../transport/proxyAgentFactory";
import type { UidLiveCheckResult } from "../../types/models";
import type { SessionContext } from "../SessionContext";

/**
 * Checks whether Facebook UIDs are live or checkpointed/disabled via the lightweight
 * public Graph picture endpoint (`?redirect=false`) without consuming session cookies.
 * Default silhouette URLs (`static.xx.fbcdn.net` / `is_silhouette: true` with empty data)
 * indicate a locked/checkpointed/disabled UID.
 */
export async function checkUidLiveStatusBatch(
  uids: string[],
  options: { proxy?: string; concurrency?: number; timeoutMs?: number } = {}
): Promise<UidLiveCheckResult[]> {
  const cleanUids = Array.from(
    new Set(uids.map((u) => String(u || "").trim()).filter((u) => /^\d+$/.test(u)))
  );
  if (cleanUids.length === 0) return [];

  const proxyAgents = createProxyAgents(options.proxy);
  const client = axios.create({
    timeout: options.timeoutMs ?? 10_000,
    proxy: false,
    httpAgent: proxyAgents?.httpAgent,
    httpsAgent: proxyAgents?.httpsAgent,
    validateStatus: () => true,
  });

  const concurrency = Math.max(1, Math.min(options.concurrency ?? 10, 50));
  const results: UidLiveCheckResult[] = new Array(cleanUids.length);
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < cleanUids.length) {
      const idx = cursor++;
      const uid = cleanUids[idx];
      try {
        const res = await client.get<{
          data?: { url?: string; is_silhouette?: boolean; height?: number };
          error?: unknown;
        }>(`https://graph.facebook.com/${uid}/picture?type=normal&redirect=false`);

        const data = res.data?.data;
        const url = typeof data?.url === "string" ? data.url : "";
        if (!url || res.data?.error || url.includes("static.xx.fbcdn.net/rsrc.php")) {
          results[idx] = { uid, status: "checkpoint_or_die" };
        } else {
          results[idx] = { uid, status: "live", avatarUrl: url };
        }
      } catch {
        results[idx] = { uid, status: "unknown" };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, cleanUids.length) }, () => worker()));
  return results;
}

export function createHealthApis(ctx: SessionContext) {
  async function checkUidLiveStatus(
    uids: string | string[],
    concurrency = 10
  ): Promise<UidLiveCheckResult[]> {
    const list = Array.isArray(uids) ? uids : [uids];
    return checkUidLiveStatusBatch(list, {
      proxy: ctx.httpClient.proxyUrl,
      concurrency,
    });
  }

  return {
    checkUidLiveStatus,
  };
}
