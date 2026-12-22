import type { StateMessage } from "@krikbuzz/shared";

/** The last scorecard, kept so the installed app shows something useful without a network. */
export interface SavedScorecard {
  snapshot: StateMessage;
  savedAt: number;
}

const STORAGE_KEY = "krikbuzz.scorecard";
const SAVE_EVERY_MS = 5_000;
let lastSavedAt = 0;

export function saveScorecard(snapshot: StateMessage): void {
  const now = Date.now();
  if (now - lastSavedAt < SAVE_EVERY_MS) return;
  lastSavedAt = now;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ snapshot, savedAt: now } satisfies SavedScorecard));
  } catch {
    // Storage is full or blocked. Offline viewing is a bonus, so carry on.
  }
}

export function readScorecard(): SavedScorecard | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as SavedScorecard | null;
  } catch {
    return null;
  }
}
