import axios from "axios";
import { describe, expect, it, vi } from "vitest";
import {
  CheckpointError,
  classifyHtmlResponse,
  classifyJsonPayload,
  checkUidLiveStatusBatch,
  createProxyAgents,
  FcaClient,
  normalizeProxyUrl,
  ValidationError,
} from "../src";

describe("v4.1.0 Proxy Agent Factory, UID Health Check & Checkpoint Subtypes", () => {
  it("normalizes MMO shorthand and standard HTTP/SOCKS4/SOCKS5 proxy URLs", () => {
    expect(normalizeProxyUrl("103.1.2.3:8080")).toBe("http://103.1.2.3:8080");
    expect(normalizeProxyUrl("103.1.2.3:8080:user1:pass:word")).toBe(
      "http://user1:pass%3Aword@103.1.2.3:8080"
    );
    expect(normalizeProxyUrl("socks5://u:p@127.0.0.1:1080")).toBe("socks5://u:p@127.0.0.1:1080");

    const socks5 = createProxyAgents("socks5://user:pass@127.0.0.1:1080");
    expect(socks5?.protocol).toBe("socks5");
    expect(socks5?.httpAgent).toBeDefined();
    expect(socks5?.httpsAgent).toBeDefined();
    expect(socks5?.wsAgent).toBeDefined();

    const socks4 = createProxyAgents("socks4://127.0.0.1:1081");
    expect(socks4?.protocol).toBe("socks4");

    const http = createProxyAgents("103.1.2.3:3128:admin:secret");
    expect(http?.protocol).toBe("http");
    expect(http?.normalizedUrl).toBe("http://admin:secret@103.1.2.3:3128");

    expect(() => createProxyAgents("ftp://127.0.0.1:21")).toThrow(ValidationError);
  });

  it("classifies Checkpoint 282, 956, 2FA approvals, and Disabled subtypes accurately", () => {
    const cp282 = classifyHtmlResponse({
      url: "https://www.facebook.com/checkpoint/1501092823525282/?next=https%3A%2F%2Fwww.facebook.com%2F",
      status: 200,
      body: "<html>checkpoint</html>",
    });
    expect(cp282).toBeInstanceOf(CheckpointError);
    expect((cp282 as CheckpointError).checkpointType).toBe("282_human_verification");

    const cp956 = classifyHtmlResponse({
      url: "https://www.facebook.com/checkpoint/828281030927956/",
      status: 200,
      body: "<html>checkpoint</html>",
    });
    expect(cp956).toBeInstanceOf(CheckpointError);
    expect((cp956 as CheckpointError).checkpointType).toBe("956_account_locked");

    const cp2fa = classifyHtmlResponse({
      url: "https://www.facebook.com/checkpoint/?next",
      status: 200,
      body: '<form><input name="approvals_code" /></form>',
    });
    expect((cp2fa as CheckpointError).checkpointType).toBe("2fa_approvals");

    const cpJson = classifyJsonPayload({
      error: 1357004,
      errorSubcode: 1501092823525282,
      errorSummary: "Checkpoint required",
    });
    expect(cpJson).toBeInstanceOf(CheckpointError);
    expect((cpJson as CheckpointError).checkpointType).toBe("282_human_verification");
  });

  it("checks batch UID live status via Graph picture redirect without cookies", async () => {
    const getSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/1000001/")) {
        return {
          data: {
            data: {
              url: "https://scontent.fsgn2-1.fna.fbcdn.net/v/t39.30808-1/real_avatar.jpg",
              is_silhouette: false,
            },
          },
        };
      }
      return {
        data: {
          data: {
            url: "https://static.xx.fbcdn.net/rsrc.php/v3/yo/r/UlIqmHJn-SK.gif",
            is_silhouette: true,
          },
        },
      };
    });
    vi.spyOn(axios, "create").mockReturnValue({ get: getSpy } as never);

    const res = await checkUidLiveStatusBatch(["1000001", "1000002", "1000001", "invalid"]);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ uid: "1000001", status: "live" });
    expect(res[1]).toMatchObject({ uid: "1000002", status: "checkpoint_or_die" });
    vi.restoreAllMocks();

    const client = new FcaClient({ proxy: "socks5://127.0.0.1:1080" });
    expect(client.httpClient.proxyUrl).toBe("socks5://127.0.0.1:1080");
    await client.destroy();
  });
});
