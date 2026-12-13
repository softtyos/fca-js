export type FcaErrorCode =
  | "SESSION_EXPIRED"
  | "CHECKPOINT_REQUIRED"
  | "ACCOUNT_RESTRICTED"
  | "RATE_LIMITED"
  | "MQTT_DISCONNECTED"
  | "PROTOCOL_PARSE_ERROR"
  | "NETWORK_ERROR"
  | "TIMEOUT_ERROR"
  | "VALIDATION_ERROR";

export type CheckpointType =
  | "282_human_verification"
  | "956_account_locked"
  | "2fa_approvals"
  | "disabled"
  | "unknown";

export interface FcaErrorOptions {
  code: FcaErrorCode;
  message: string;
  isFatal?: boolean;
  shouldStopAutomation?: boolean;
  retryAfterMs?: number;
  fbErrorCode?: number | string;
  fbErrorSubcode?: number | string;
  checkpointType?: CheckpointType;
  cause?: unknown;
}

export class FcaError extends Error {
  public readonly code: FcaErrorCode;
  public readonly isFatal: boolean;
  public readonly shouldStopAutomation: boolean;
  public readonly retryAfterMs?: number;
  public readonly fbErrorCode?: number | string;
  public readonly fbErrorSubcode?: number | string;
  public readonly timestamp: string;

  constructor(opts: FcaErrorOptions) {
    super(opts.message, opts.cause ? { cause: opts.cause } : undefined);
    this.name = "FcaError";
    this.code = opts.code;
    this.isFatal = opts.isFatal ?? false;
    this.shouldStopAutomation = opts.shouldStopAutomation ?? false;
    this.retryAfterMs = opts.retryAfterMs;
    this.fbErrorCode = opts.fbErrorCode;
    this.fbErrorSubcode = opts.fbErrorSubcode;
    this.timestamp = new Date().toISOString();
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      isFatal: this.isFatal,
      shouldStopAutomation: this.shouldStopAutomation,
      retryAfterMs: this.retryAfterMs,
      fbErrorCode: this.fbErrorCode,
      fbErrorSubcode: this.fbErrorSubcode,
      timestamp: this.timestamp,
    };
  }
}

export class CheckpointError extends FcaError {
  public readonly checkpointType: CheckpointType;

  constructor(message = "Account requires checkpoint verification", opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "CHECKPOINT_REQUIRED",
      message,
      isFatal: true,
      shouldStopAutomation: true,
      ...opts,
    });
    this.name = "CheckpointError";
    this.checkpointType = opts.checkpointType ?? "unknown";
  }
}

export class SessionExpiredError extends FcaError {
  constructor(message = "Session has expired or cookies are invalid", opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "SESSION_EXPIRED",
      message,
      isFatal: true,
      shouldStopAutomation: true,
      ...opts,
    });
    this.name = "SessionExpiredError";
  }
}

export class AccountRestrictedError extends FcaError {
  constructor(message = "Account is temporarily restricted by Facebook", opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "ACCOUNT_RESTRICTED",
      message,
      isFatal: false,
      shouldStopAutomation: true,
      ...opts,
    });
    this.name = "AccountRestrictedError";
  }
}

export class RateLimitError extends FcaError {
  constructor(message = "Rate limit exceeded", opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "RATE_LIMITED",
      message,
      isFatal: false,
      shouldStopAutomation: false,
      ...opts,
    });
    this.name = "RateLimitError";
  }
}

export class ValidationError extends FcaError {
  constructor(message: string, opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "VALIDATION_ERROR",
      message,
      isFatal: false,
      shouldStopAutomation: false,
      ...opts,
    });
    this.name = "ValidationError";
  }
}

export class ProtocolParseError extends FcaError {
  constructor(message: string, opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "PROTOCOL_PARSE_ERROR",
      message,
      isFatal: false,
      shouldStopAutomation: false,
      ...opts,
    });
    this.name = "ProtocolParseError";
  }
}

export class NetworkError extends FcaError {
  constructor(message: string, opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "NETWORK_ERROR",
      message,
      isFatal: false,
      shouldStopAutomation: false,
      ...opts,
    });
    this.name = "NetworkError";
  }
}

export class MqttDisconnectedError extends FcaError {
  constructor(message = "MQTT connection closed or disconnected", opts: Partial<FcaErrorOptions> = {}) {
    super({
      code: "MQTT_DISCONNECTED",
      message,
      isFatal: false,
      shouldStopAutomation: false,
      ...opts,
    });
    this.name = "MqttDisconnectedError";
  }
}
