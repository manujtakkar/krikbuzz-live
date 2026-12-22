const UNIQUE_VIOLATION = "23505";

/** Drizzle wraps driver errors, so look through the chain of causes. */
export function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if ("code" in current && current.code === UNIQUE_VIOLATION) return true;
  }
  return false;
}
