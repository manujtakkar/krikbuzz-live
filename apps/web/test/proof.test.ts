import { describe, expect, it } from "vitest";
import { checkOrder, clockAhead, judgeCrowd } from "../src/proof/verdicts";

const ball = (seq: number, arrivedAt: number, writtenAt = 0) => ({ seq, arrivedAt, writtenAt });

describe("the verdicts on the proof page", () => {
  it("passes only a complete replay, once each and in order", () => {
    const good = { missing: 0, repeated: 0, isInOrder: true };
    expect(checkOrder([5, 6, 7], 5, 7)).toEqual(good);
    expect(checkOrder([5, 7], 5, 7)).toEqual({ ...good, missing: 1 });
    expect(checkOrder([5, 6, 6, 7], 5, 7)).toEqual({ ...good, repeated: 1, isInOrder: false });
    expect(checkOrder([5, 7, 6], 5, 7)).toEqual({ ...good, isInOrder: false });
    expect(checkOrder([], 5, 6)).toEqual({ ...good, missing: 2 });
    expect(checkOrder([], 5, 4)).toEqual(good);
  });

  it("counts every delivery, and measures the slowest fan", () => {
    const fans = [
      [ball(1, 5), ball(2, 100), ball(3, 200)], // Ball 1 is from before the test and does not count.
      [ball(2, 130), ball(3, 210)],
    ];
    expect(judgeCrowd(fans, 2, 3, 0)).toEqual({
      expected: 4,
      delivered: 4,
      isInOrder: true,
      spreadMs: 30,
      slowestMs: 210,
    });
    expect(judgeCrowd([...fans, [ball(3, 220)]], 2, 3, 0)).toMatchObject({ expected: 6, delivered: 5 });
  });

  it("allows for a device whose clock is wrong", () => {
    // The device's clock is 5 seconds behind. The server answered 20 ms after we asked.
    const ahead = clockAhead(15_020, 10_000, 10_040);
    expect(ahead).toBe(5_000);
    expect(judgeCrowd([[ball(1, 20_060, 25_000)]], 1, 1, ahead).slowestMs).toBe(60);
  });
});
