import { currentInnings, hasOverStarted } from "./engine";
import { OVERS_PER_INNINGS, type InningsNumber, type MatchState } from "./types";
import { BUCKETS, type Bucket } from "./types";

export const EXACT_POINTS = 10;
export const ADJACENT_POINTS = 3;

export function bucketForRuns(runs: number): Bucket {
  if (runs <= 5) return "0-5";
  return runs <= 10 ? "6-10" : "11+";
}

/** 10 for the right bucket, 3 for a neighbouring one, otherwise 0. */
export function scorePrediction(bucket: Bucket, runsInOver: number): number {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketForRuns(runsInOver)));
  return [EXACT_POINTS, ADJACENT_POINTS, 0][distance]!;
}

/** The next over a fan can predict, or null when this match has none left. */
export function nextPredictableOver(state: MatchState): { innings: InningsNumber; over: number } | null {
  if (state.status === "complete") return null;
  const innings = currentInnings(state);
  const over = (innings.overs.at(-1)?.over ?? 0) + 1;
  if (over <= OVERS_PER_INNINGS && !hasOverStarted(state, innings.number, over)) {
    return { innings: innings.number, over };
  }
  return innings.number === 1 ? { innings: 2, over: 1 } : null;
}
