import * as cheerio from "cheerio";
import { CheckpointError, ProtocolParseError, SessionExpiredError } from "../errors/FcaError";
import { findFirstByPredicate } from "../utils/jsonTraversal";

export interface BootstrapData {
  userId: string;
  fbDtsg: string;
  jazoest: string;
  irisSeqId?: string;
  mqttEndpoint?: string;
  region?: string;
  revision?: number;
}

function computeJazoest(fbDtsg: string): string {
  let sum = 0;
  for (let i = 0; i < fbDtsg.length; i++) {
    sum += fbDtsg.charCodeAt(i);
  }
  return `2${sum}`;
}

function extractFromRegex(html: string, patterns: RegExp[]): string | undefined {
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match && match[1]) {
      return match[1];
    }
  }
  return undefined;
}

/**
 * Parses Facebook's initial HTML page to extract session bootstrap tokens:
 * userId, fb_dtsg, jazoest, mqttEndpoint, region, irisSeqId, and client revision.
 */
export function parseBootstrapHtml(html: string, fallbackUserId?: string): BootstrapData {
  if (!html || typeof html !== "string") {
    throw new ProtocolParseError("Empty HTML received during session bootstrap");
  }

  const $ = cheerio.load(html);
  const pageTitle = $("title").first().text().trim();
  const lowerHtml = html.toLowerCase();
  let userId: string | undefined;
  let fbDtsg: string | undefined;
  let mqttEndpoint: string | undefined;
  let region: string | undefined;
  let irisSeqId: string | undefined;
  let revision: number | undefined;

  // 1. Parse embedded <script type="application/json"> blocks
  $('script[type="application/json"]').each((_i, el) => {
    const raw = $(el).text();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);

      if (!fbDtsg) {
        const dtsgNode = findFirstByPredicate(parsed, (k, v) => k === "DTSGInitialData" && typeof v === "object" && v !== null) as
          | { token?: string }
          | undefined;
        if (dtsgNode?.token) {
          fbDtsg = dtsgNode.token;
        }
      }

      if (!userId) {
        const userNode = findFirstByPredicate(
          parsed,
          (k, v) => k === "CurrentUserInitialData" && typeof v === "object" && v !== null
        ) as { USER_ID?: string; ACCOUNT_ID?: string } | undefined;
        const candidate = userNode?.USER_ID || userNode?.ACCOUNT_ID;
        if (candidate && candidate !== "0") {
          userId = String(candidate);
        }
      }

      if (!mqttEndpoint) {
        const mqttNode = findFirstByPredicate(
          parsed,
          (k, v) => k === "MqttWebConfig" && typeof v === "object" && v !== null
        ) as { endpoint?: string } | undefined;
        if (mqttNode?.endpoint) {
          mqttEndpoint = mqttNode.endpoint;
        }
      }

      if (!irisSeqId) {
        const seqVal = findFirstByPredicate(
          parsed,
          (k, v) => k === "irisSeqID" && (typeof v === "string" || typeof v === "number")
        );
        if (seqVal !== undefined) {
          irisSeqId = String(seqVal);
        }
      }

      if (revision === undefined) {
        const revVal = findFirstByPredicate(
          parsed,
          (k, v) => k === "client_revision" && typeof v === "number"
        );
        if (typeof revVal === "number") {
          revision = revVal;
        }
      }
    } catch {
      // Ignore non-JSON script blocks
    }
  });

  // 2. Regex fallbacks for inline script assignments
  if (!fbDtsg) {
    fbDtsg = extractFromRegex(html, [
      /"DTSGInitialData",\[\],\{"token":"([^"]+)"/,
      /"token":"([^"]+)"[^}]*"async_get_token"/,
      /name="fb_dtsg"\s+value="([^"]+)"/,
    ]);
  }

  if (!userId) {
    const matchedUid = extractFromRegex(html, [
      /"USER_ID":"(\d+)"/,
      /"ACCOUNT_ID":"(\d+)"/,
      /"actorID":"(\d+)"/,
    ]);
    if (matchedUid && matchedUid !== "0") {
      userId = matchedUid;
    }
  }

  if (!mqttEndpoint) {
    const rawEndpoint = extractFromRegex(html, [
      /"endpoint":"(wss:\\\/\\\/[^"]+)"/,
      /"endpoint":"(wss:\/\/[^"]+)"/,
    ]);
    if (rawEndpoint) {
      mqttEndpoint = rawEndpoint.replace(/\\\//g, "/");
    }
  }

  if (mqttEndpoint) {
    try {
      const parsedUrl = new URL(mqttEndpoint);
      region = parsedUrl.searchParams.get("region") ?? undefined;
    } catch {
      // Ignore malformed URL
    }
  }

  if (!fbDtsg) {
    const isCheckpointPage =
      lowerHtml.includes("/checkpoint/") ||
      lowerHtml.includes("two_step_verification") ||
      lowerHtml.includes("checkpoint_title") ||
      lowerHtml.includes("1501092823525282") ||
      lowerHtml.includes("828281030927956");
    if (isCheckpointPage) {
      throw new CheckpointError("Facebook security checkpoint required during bootstrap");
    }

    const isLoginOrLoggedOutPage =
      /"USER_ID"\s*:\s*"0"/.test(html) ||
      /"ACCOUNT_ID"\s*:\s*"0"/.test(html) ||
      html.includes('id="login_form"') ||
      html.includes('action="/login/') ||
      (html.includes('name="email"') && html.includes('name="pass"'));
    if (isLoginOrLoggedOutPage) {
      throw new SessionExpiredError("Facebook returned login page during bootstrap — session cookies expired");
    }
  }

  if (!userId && fallbackUserId) {
    userId = fallbackUserId;
  }

  if (!userId || userId === "0") {
    throw new SessionExpiredError("Unable to extract authenticated user ID from Facebook HTML");
  }

  if (!fbDtsg) {
    throw new ProtocolParseError(
      `Unable to extract fb_dtsg token from Facebook HTML${pageTitle ? ` (title: "${pageTitle}")` : ""}`
    );
  }

  return {
    userId,
    fbDtsg,
    jazoest: computeJazoest(fbDtsg),
    irisSeqId,
    mqttEndpoint,
    region,
    revision,
  };
}
