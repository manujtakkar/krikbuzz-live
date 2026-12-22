/** An error that is safe to show to the client. Anything else becomes a generic 500. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = "invalid_input") => new HttpError(400, code, message);
export const unauthorized = (message = "Log in to do this.") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "You do not have permission to do this.") =>
  new HttpError(403, "forbidden", message);
export const matchNotFound = () => new HttpError(404, "match_not_found", "No match exists with this id.");
export const conflict = (code: string, message: string) => new HttpError(409, code, message);
export const rateLimited = (message: string, retryAfterMs: number) =>
  new HttpError(429, "rate_limited", message, {
    "retry-after": String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
  });
