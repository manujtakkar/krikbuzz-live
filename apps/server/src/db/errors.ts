const UNIQUE_VIOLATION = "23505";
/** Postgres text cannot hold a NUL character. */
const INVALID_TEXT = "22021";

export const isUniqueViolation = (error: unknown) => hasCode(error, UNIQUE_VIOLATION);
export const isUnstorableText = (error: unknown) => hasCode(error, INVALID_TEXT);

/** Drizzle wraps driver errors, so look through the chain of causes. */
function hasCode(error: unknown, code: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if ("code" in current && current.code === code) return true;
  }
  return false;
}
