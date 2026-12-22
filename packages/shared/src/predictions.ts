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
