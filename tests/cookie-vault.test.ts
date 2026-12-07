import { describe, expect, it } from "vitest";
import { CookieVault, redactString, redactValue } from "../src";

describe("CookieVault & Logger redaction", () => {
  it("imports both FCA (key/value) and Cookie-Editor (name/value) formats and syncs .facebook.com + .messenger.com", async () => {
    const vault = new CookieVault({ debounceMs: 10 });

    await vault.importAppState([
      { key: "c_user", value: "99887766", domain: ".facebook.com", path: "/" },
      { name: "xs", value: "secret_xs_val", domain: ".facebook.com", path: "/", expirationDate: Math.floor(Date.now() / 1000) + 86400 },
    ]);

    const fbHeader = await vault.getCookieHeader("https://www.facebook.com/");
    const msgrHeader = await vault.getCookieHeader("https://www.messenger.com/");

    expect(fbHeader).toContain("c_user=99887766");
    expect(fbHeader).toContain("xs=secret_xs_val");
    expect(msgrHeader).toContain("c_user=99887766");
    expect(msgrHeader).toContain("xs=secret_xs_val");

    const exported = await vault.exportAppState();
    expect(exported.some((c) => c.key === "c_user" && c.domain === ".facebook.com")).toBe(true);
    expect(exported.some((c) => c.key === "c_user" && c.domain === ".messenger.com")).toBe(true);
    vault.clearTimers();
  });

  it("emits onCookiesChanged when Set-Cookie updates core session cookies", async () => {
    let updatedCount = 0;
    const vault = new CookieVault({
      debounceMs: 10,
      onCookiesChanged: (snapshot) => {
        if (snapshot.some((c) => c.key === "xs" && c.value === "rotated_xs")) {
          updatedCount++;
        }
      },
    });

    await vault.setCookiesFromHeader(
      ["xs=rotated_xs; Domain=.facebook.com; Path=/; Secure; HttpOnly"],
      "https://www.facebook.com/"
    );

    await new Promise((r) => setTimeout(r, 40));
    expect(updatedCount).toBe(1);
    vault.clearTimers();
  });

  it("redacts sensitive cookie and token fields in strings and objects", () => {
    const safeStr = redactString("Cookie: c_user=12345; xs=my_secret_xs; fb_dtsg=AQG12345");
    expect(safeStr).toContain("c_user=[REDACTED]");
    expect(safeStr).toContain("xs=[REDACTED]");
    expect(safeStr).toContain("fb_dtsg=[REDACTED]");
    expect(safeStr).not.toContain("my_secret_xs");

    const safeObj = redactValue({
      xs: "secret",
      fb_dtsg: "token",
      nested: { cookie: "c_user=1; xs=2", ok: "visible" },
    }) as Record<string, unknown>;

    expect(safeObj.xs).toBe("[REDACTED]");
    expect(safeObj.fb_dtsg).toBe("[REDACTED]");
    expect((safeObj.nested as Record<string, unknown>).cookie).toBe("[REDACTED]");
    expect((safeObj.nested as Record<string, unknown>).ok).toBe("visible");
  });
});
