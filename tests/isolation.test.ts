import { describe, expect, it } from "vitest";
import { FcaClient } from "../src";

describe("Multi-account per-instance isolation", () => {
  it("isolates CookieVault, BrowserProfile, proxy, and headers across 3 concurrent FcaClient instances", async () => {
    const c1 = new FcaClient({
      proxy: "http://user1:pass1@10.0.0.1:8080",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    const c2 = new FcaClient({
      proxy: "http://user2:pass2@10.0.0.2:8080",
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    });
    const c3 = new FcaClient({
      proxy: "http://user3:pass3@10.0.0.3:8080",
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    });

    await Promise.all([
      c1.cookieVault.importAppState([
        { key: "c_user", value: "1000001", domain: ".facebook.com", path: "/" },
        { key: "xs", value: "xs_token_1", domain: ".facebook.com", path: "/" },
      ]),
      c2.cookieVault.importAppState([
        { key: "c_user", value: "1000002", domain: ".facebook.com", path: "/" },
        { key: "xs", value: "xs_token_2", domain: ".facebook.com", path: "/" },
      ]),
      c3.cookieVault.importAppState([
        { key: "c_user", value: "1000003", domain: ".facebook.com", path: "/" },
        { key: "xs", value: "xs_token_3", domain: ".facebook.com", path: "/" },
      ]),
    ]);

    expect(await c1.cookieVault.getCookieValue("c_user")).toBe("1000001");
    expect(await c2.cookieVault.getCookieValue("c_user")).toBe("1000002");
    expect(await c3.cookieVault.getCookieValue("c_user")).toBe("1000003");

    expect(c1.httpClient.proxyUrl).toBe("http://user1:pass1@10.0.0.1:8080");
    expect(c2.httpClient.proxyUrl).toBe("http://user2:pass2@10.0.0.2:8080");
    expect(c3.httpClient.proxyUrl).toBe("http://user3:pass3@10.0.0.3:8080");

    const h1 = c1.browserProfile.getBaseHeaders("https://www.facebook.com/");
    const h2 = c2.browserProfile.getBaseHeaders("https://www.facebook.com/");
    const h3 = c3.browserProfile.getBaseHeaders("https://www.facebook.com/");

    expect(h1["Sec-CH-UA-Platform"]).toBe('"Windows"');
    expect(h1["Sec-CH-UA"]).toContain('v="131"');

    expect(h2["Sec-CH-UA-Platform"]).toBe('"macOS"');
    expect(h2["Sec-CH-UA"]).toContain('v="132"');

    expect(h3["Sec-CH-UA-Platform"]).toBe('"Linux"');
    expect(h3["Sec-CH-UA"]).toContain('v="133"');

    await Promise.all([c1.destroy(), c2.destroy(), c3.destroy()]);
  });
});
