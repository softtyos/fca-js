import {
  AccountRestrictedError,
  CheckpointError,
  type CheckpointType,
  FcaError,
  NetworkError,
  RateLimitError,
  SessionExpiredError,
} from "./FcaError";

export function detectCheckpointSubtype(urlOrText: string): CheckpointType {
  const s = urlOrText.toLowerCase();
  if (
    s.includes("828281030927956") ||
    s.includes("/checkpoint/956") ||
    s.includes("code_956") ||
    /\b956\b/.test(s)
  ) {
    return "956_account_locked";
  }
  if (
    s.includes("1501092823525282") ||
    s.includes("/checkpoint/282") ||
    s.includes("code_282") ||
    /\b282\b/.test(s)
  ) {
    return "282_human_verification";
  }
  if (s.includes("approvals_code") || s.includes("two_step_verification") || s.includes("two-factor")) {
    return "2fa_approvals";
  }
  if (s.includes("disabled") || s.includes("account has been disabled") || s.includes("vô hiệu hóa")) {
    return "disabled";
  }
  return "unknown";
}

export interface HttpResponseClassificationInput {
  url?: string;
  status?: number;
  body?: unknown;
  headers?: Record<string, unknown>;
}

function extractRetryAfterMs(headers?: Record<string, unknown>): number | undefined {
  if (!headers) return undefined;
  const raw = headers["retry-after"] ?? headers["Retry-After"];
  if (typeof raw === "string") {
    const secs = Number(raw);
    if (!Number.isNaN(secs) && secs >= 0) {
      return secs * 1000;
    }
  }
  return undefined;
}

/**
 * Classifies an HTML response or redirect URL from Facebook into a typed FcaError.
 * Returns null if the response looks healthy.
 */
export function classifyHtmlResponse(input: HttpResponseClassificationInput): FcaError | null {
  const url = (input.url ?? "").toLowerCase();
  const status = input.status;
  const html = typeof input.body === "string" ? input.body : "";
  const lowerHtml = html.toLowerCase();

  if (status === 429) {
    return new RateLimitError("Facebook returned HTTP 429 Too Many Requests", {
      retryAfterMs: extractRetryAfterMs(input.headers),
    });
  }

  // Checkpoint detection via URL or HTML form
  if (
    url.includes("/checkpoint/") ||
    url.includes("/checkpoint?") ||
    url.endsWith("/checkpoint") ||
    (lowerHtml.includes("checkpoint") &&
      (lowerHtml.includes("checkpointsubmit") ||
        lowerHtml.includes("/checkpoint/") ||
        lowerHtml.includes("approvals_code") ||
        lowerHtml.includes("name=\"nh\"")))
  ) {
    const checkpointType = detectCheckpointSubtype(`${url} ${lowerHtml}`);
    return new CheckpointError("Facebook account hit a security checkpoint", {
      fbErrorCode: 1357004,
      checkpointType,
    });
  }

  // Login redirect / expired session
  if (
    url.includes("/login.php") ||
    url.includes("/login/") ||
    url.endsWith("/login") ||
    (lowerHtml.includes("login_form") && !lowerHtml.includes("dtsginitialdata"))
  ) {
    return new SessionExpiredError("Redirected to Facebook login page; session cookies expired", {
      fbErrorCode: 1357001,
    });
  }

  return null;
}

/**
 * Classifies a parsed Facebook JSON/GraphQL payload into a typed FcaError.
 * Returns null if no error is present.
 */
export function classifyJsonPayload(payload: unknown): FcaError | null {
  if (!payload || typeof payload !== "object") return null;

  const obj = payload as Record<string, unknown>;
  const rawError = obj.error ?? obj.errorCode ?? (Array.isArray(obj.errors) ? (obj.errors[0] as Record<string, unknown>)?.code : undefined);
  const errorObj = typeof obj.error === "object" && obj.error !== null ? (obj.error as Record<string, unknown>) : undefined;

  const code = errorObj?.code ?? rawError;
  const subcode = errorObj?.error_subcode ?? obj.errorSubcode;
  const summary =
    (typeof obj.errorSummary === "string" ? obj.errorSummary : undefined) ??
    (typeof obj.errorDescription === "string" ? obj.errorDescription : undefined) ??
    (typeof errorObj?.message === "string" ? errorObj.message : undefined) ??
    (Array.isArray(obj.errors) && typeof (obj.errors[0] as Record<string, unknown>)?.message === "string"
      ? String((obj.errors[0] as Record<string, unknown>).message)
      : undefined);

  if (code === undefined || code === null) {
    // Check redirect field inside Facebook JSON payload
    if (typeof obj.redirect === "string") {
      return classifyHtmlResponse({ url: obj.redirect });
    }
    return null;
  }

  const numCode = Number(code);

  // Checkpoint
  if (numCode === 1357004 || numCode === 405 || (summary && summary.toLowerCase().includes("checkpoint"))) {
    const checkpointType = detectCheckpointSubtype(`${String(subcode ?? "")} ${summary ?? ""}`);
    return new CheckpointError(summary ?? "Facebook checkpoint required", {
      fbErrorCode: code as number | string,
      fbErrorSubcode: subcode as number | string | undefined,
      checkpointType,
    });
  }

  // Session expired / not logged in / invalid OAuth
  if (numCode === 1357001 || numCode === 190 || numCode === 1357006) {
    return new SessionExpiredError(summary ?? "Facebook session expired or not logged in", {
      fbErrorCode: code as number | string,
      fbErrorSubcode: subcode as number | string | undefined,
    });
  }

  // Temporarily blocked / spam / community standards
  if (numCode === 368 || numCode === 1390008 || numCode === 1545012) {
    return new AccountRestrictedError(summary ?? "Action temporarily blocked by Facebook (368)", {
      fbErrorCode: code as number | string,
      fbErrorSubcode: subcode as number | string | undefined,
    });
  }

  // Rate limit
  if (numCode === 4 || numCode === 17 || numCode === 32 || numCode === 613) {
    return new RateLimitError(summary ?? "Facebook API rate limit reached", {
      fbErrorCode: code as number | string,
      fbErrorSubcode: subcode as number | string | undefined,
    });
  }

  return new FcaError({
    code: "PROTOCOL_PARSE_ERROR",
    message: summary ?? `Facebook returned error code ${String(code)}`,
    fbErrorCode: code as number | string,
    fbErrorSubcode: subcode as number | string | undefined,
  });
}

/**
 * Classifies low-level network/Axios errors.
 */
export function classifyNetworkError(err: unknown): FcaError {
  if (err instanceof FcaError) return err;

  const anyErr = err as { code?: string; message?: string; response?: { status?: number; headers?: Record<string, unknown> } };
  const status = anyErr?.response?.status;

  if (status === 429) {
    return new RateLimitError("HTTP 429 Too Many Requests", {
      retryAfterMs: extractRetryAfterMs(anyErr.response?.headers),
      cause: err,
    });
  }

  if (anyErr?.code === "ECONNABORTED" || anyErr?.code === "ETIMEDOUT") {
    return new FcaError({
      code: "TIMEOUT_ERROR",
      message: anyErr.message ?? "Request timed out",
      cause: err,
    });
  }

  return new NetworkError(anyErr?.message ?? "Network request failed", { cause: err });
}
