import { DrizzleQueryError } from "drizzle-orm";

/** The part of Pino that services use. Tests can pass a silent one. */
export interface Logger {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
  error(details: object, message: string): void;
}

interface LoggedError {
  type: string;
  message: string;
  stack: string;
  [detail: string]: unknown;
}

/**
 * Turns an error into what we log. A Drizzle error carries the query's parameters in its message,
 * which can be a password hash or an email address, so only its SQL and its cause are kept.
 */
export function describeError(error: unknown): LoggedError {
  if (error instanceof DrizzleQueryError) return { ...describeError(error.cause), query: error.query };
  if (!(error instanceof Error)) return { type: typeof error, message: String(error), stack: "" };
  return {
    type: error.name,
    message: error.message,
    stack: error.stack ?? "",
    ...("code" in error ? { code: error.code } : {}),
    ...(error.cause ? { cause: describeError(error.cause) } : {}),
  };
}
