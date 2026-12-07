import { ProtocolParseError } from "../../errors/FcaError";
import { classifyJsonPayload } from "../../errors/errorClassifier";

const FB_JSON_PREFIX = /^\s*for\s*\(\s*;\s*;\s*\)\s*;\s*/;

/**
 * Strips Facebook's `for (;;);` anti-XSSI prefix and parses single or newline-delimited JSON payloads.
 */
export function stripFacebookPrefix(raw: string): string {
  return raw.replace(FB_JSON_PREFIX, "").trim();
}

export function parseFacebookJson<T = Record<string, unknown>>(raw: unknown): T {
  if (raw !== null && typeof raw === "object") {
    const err = classifyJsonPayload(raw);
    if (err) throw err;
    return raw as T;
  }

  if (typeof raw !== "string") {
    throw new ProtocolParseError("Expected string or object for Facebook JSON payload");
  }

  const cleaned = stripFacebookPrefix(raw);
  if (!cleaned) {
    throw new ProtocolParseError("Empty Facebook JSON response");
  }

  try {
    const parsed = JSON.parse(cleaned);
    const err = classifyJsonPayload(parsed);
    if (err) throw err;
    return parsed as T;
  } catch (err) {
    if (err instanceof Error && err.name !== "SyntaxError") {
      throw err;
    }
    // Try multi-JSON lines (graphqlbatch)
    const multi = parseFacebookJsonStream(cleaned);
    if (multi.length > 0) {
      for (const item of multi) {
        const fbErr = classifyJsonPayload(item);
        if (fbErr) throw fbErr;
      }
      return multi[0] as T;
    }
    throw new ProtocolParseError("Failed to parse Facebook JSON response", { cause: err });
  }
}

export function parseFacebookJsonStream(raw: string): Array<Record<string, unknown>> {
  const cleaned = stripFacebookPrefix(raw);
  if (!cleaned) return [];

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const results: Array<Record<string, unknown>> = [];

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") {
        results.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Skip unparseable fragments
    }
  }

  return results;
}
