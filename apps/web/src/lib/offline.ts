import { DEMO_MATCH, type StateMessage } from "@krikbuzz/shared";
import { MATCH } from "./currentMatch";

/** The last scorecard of each match, kept so the installed app shows something useful without a network. */
export interface SavedScorecard {
  snapshot: StateMessage;
  savedAt: number;
}

const STORAGE_KEY = `krikbuzz.scorecard${MATCH === DEMO_MATCH ? "" : `.${MATCH.id}`}`;

export function saveScorecard(snapshot: StateMessage): void {
  try {
    const saved: SavedScorecard = { snapshot, savedAt: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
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
