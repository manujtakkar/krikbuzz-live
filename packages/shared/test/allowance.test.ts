import { expect, it } from "vitest";
import { Allowance } from "../src/allowance";

it("allows five uses in any second, wherever that second starts", () => {
  const allowance = new Allowance(5, 1_000);
  const accepted: number[] = [];
  for (let now = 0; now < 3_000; now += 50) {
    if (!allowance.isLeft(now)) continue;
    allowance.use(now);
    accepted.push(now);
  }
  expect(accepted.slice(0, 6)).toEqual([0, 50, 100, 150, 200, 1_000]);
  for (const start of accepted) {
    expect(accepted.filter((at) => at >= start && at < start + 1_000).length).toBeLessThanOrEqual(5);
  }
});
