const BASE_MS = 500;
const MAX_MS = 15_000;

/**
 * Exponential backoff with full jitter. If the server restarts, thousands of clients then come back
 * spread out in time instead of all at once.
 */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  return Math.round(random() * Math.min(MAX_MS, BASE_MS * 2 ** attempt)) + 100;
}
