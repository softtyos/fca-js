export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

const SENSITIVE_KEYS = new Set([
  "c_user",
  "i_user",
  "xs",
  "fr",
  "datr",
  "sb",
  "fb_dtsg",
  "cookie",
  "cookies",
  "set-cookie",
  "authorization",
  "proxy-authorization",
  "password",
  "token",
  "access_token",
]);

const SENSITIVE_INLINE_REGEX =
  /\b(c_user|i_user|xs|fr|datr|sb|fb_dtsg)=([^;\s&"']+)/gi;

export function redactString(input: string): string {
  return input.replace(SENSITIVE_INLINE_REGEX, "$1=[REDACTED]");
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[TRUNCATED]";
  if (typeof value === "string") {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export class NoopLogger implements Logger {
  public debug(): void {}
  public info(): void {}
  public warn(): void {}
  public error(): void {}
}

export class ConsoleLogger implements Logger {
  private readonly minLevel: LogLevel;
  private static readonly ORDER: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
  };

  constructor(minLevel: LogLevel = "info") {
    this.minLevel = minLevel;
  }

  private shouldLog(level: LogLevel): boolean {
    return ConsoleLogger.ORDER[level] >= ConsoleLogger.ORDER[this.minLevel];
  }

  private emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog(level)) return;
    const safeMessage = redactString(message);
    const safeMeta = meta ? (redactValue(meta) as Record<string, unknown>) : undefined;
    const entry = safeMeta
      ? `[fca][${level.toUpperCase()}] ${safeMessage} ${JSON.stringify(safeMeta)}`
      : `[fca][${level.toUpperCase()}] ${safeMessage}`;

    switch (level) {
      case "debug":
        console.debug(entry);
        break;
      case "info":
        console.info(entry);
        break;
      case "warn":
        console.warn(entry);
        break;
      case "error":
        console.error(entry);
        break;
    }
  }

  public debug(message: string, meta?: Record<string, unknown>): void {
    this.emit("debug", message, meta);
  }

  public info(message: string, meta?: Record<string, unknown>): void {
    this.emit("info", message, meta);
  }

  public warn(message: string, meta?: Record<string, unknown>): void {
    this.emit("warn", message, meta);
  }

  public error(message: string, meta?: Record<string, unknown>): void {
    this.emit("error", message, meta);
  }
}

export const defaultLogger: Logger = new NoopLogger();
