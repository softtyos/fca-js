import { describe, expect, it } from "vitest";
import { classifyHtmlResponse, classifyJsonPayload } from "../src";

describe("errorClassifier", () => {
  it("detects Facebook Checkpoint from URL and JSON error 1357004", () => {
    const htmlErr = classifyHtmlResponse({
      url: "https://www.facebook.com/checkpoint/?next=https%3A%2F%2Fwww.facebook.com%2F",
      status: 200,
      body: "<html><body><form action='/checkpoint/'></form></body></html>",
    });
    expect(htmlErr?.code).toBe("CHECKPOINT_REQUIRED");
    expect(htmlErr?.isFatal).toBe(true);
    expect(htmlErr?.shouldStopAutomation).toBe(true);

    const jsonErr = classifyJsonPayload({ error: 1357004, errorSummary: "Checkpoint required" });
    expect(jsonErr?.code).toBe("CHECKPOINT_REQUIRED");
    expect(jsonErr?.isFatal).toBe(true);
    expect(jsonErr?.shouldStopAutomation).toBe(true);
  });

  it("detects Session Expired from /login redirect and JSON error 1357001 / 190", () => {
    const htmlErr = classifyHtmlResponse({
      url: "https://www.facebook.com/login.php?next=%2F",
      status: 200,
      body: "<html><body><form id='login_form'></form></body></html>",
    });
    expect(htmlErr?.code).toBe("SESSION_EXPIRED");
    expect(htmlErr?.isFatal).toBe(true);
    expect(htmlErr?.shouldStopAutomation).toBe(true);

    const jsonErr = classifyJsonPayload({ error: 1357001, errorSummary: "Not Logged In" });
    expect(jsonErr?.code).toBe("SESSION_EXPIRED");
    expect(jsonErr?.isFatal).toBe(true);
  });

  it("detects Account Restricted (368) with shouldStopAutomation=true", () => {
    const err = classifyJsonPayload({ error: 368, errorSummary: "Temporarily Blocked" });
    expect(err?.code).toBe("ACCOUNT_RESTRICTED");
    expect(err?.isFatal).toBe(false);
    expect(err?.shouldStopAutomation).toBe(true);
  });
});
