import { expect, it } from "vitest";
import { bucketForRuns, scorePrediction } from "../src";

it("puts run totals in the right bucket, including the edges", () => {
  expect([0, 5, 6, 10, 11, 36].map(bucketForRuns)).toEqual(["0-5", "0-5", "6-10", "6-10", "11+", "11+"]);
});

it.each([
  ["0-5", 5, 10],
  ["0-5", 6, 3],
  ["0-5", 11, 0],
  ["6-10", 0, 3],
  ["6-10", 8, 10],
  ["6-10", 20, 3],
  ["11+", 3, 0],
  ["11+", 10, 3],
  ["11+", 11, 10],
] as const)("scores %s against %i runs as %i points", (bucket, runs, points) => {
  expect(scorePrediction(bucket, runs)).toBe(points);
});
