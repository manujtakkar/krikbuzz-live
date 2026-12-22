import type { Arrival } from "./testFan";

export interface OrderVerdict {
  missing: number;
  repeated: number;
  isInOrder: boolean;
}

/** Compares the balls that arrived with all the balls from `first` to `last`. */
export function checkOrder(arrived: number[], first: number, last: number): OrderVerdict {
  const seen = new Set(arrived);
  const expected = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  return {
    missing: expected.filter((seq) => !seen.has(seq)).length,
    repeated: arrived.length - seen.size,
    isInOrder: arrived.every((seq, index) => index === 0 || seq > arrived[index - 1]!),
  };
}

export interface CrowdVerdict {
  expected: number;
  /** Deliveries, counted once per fan and ball. */
  delivered: number;
  isInOrder: boolean;
  /** The longest time between the first and the last fan getting the same ball. */
  spreadMs: number;
  /** The longest time from the server writing a ball until a fan had it. */
  slowestMs: number;
}

/**
 * Judges many fans over the same balls. `clockAheadMs` is how far the server's clock is ahead of
 * this device's, because the two never agree exactly.
 */
export function judgeCrowd(
  fans: Arrival[][],
  first: number,
  last: number,
  clockAheadMs: number,
): CrowdVerdict {
  const verdict = {
    expected: fans.length * (last - first + 1),
    delivered: 0,
    isInOrder: true,
    spreadMs: 0,
    slowestMs: 0,
  };
  const times = new Map<number, number[]>();
  for (const all of fans) {
    const balls = all.filter(({ seq }) => seq >= first && seq <= last);
    const order = checkOrder(
      balls.map(({ seq }) => seq),
      first,
      last,
    );
    verdict.delivered += last - first + 1 - order.missing;
    verdict.isInOrder &&= order.isInOrder;
    for (const { seq, arrivedAt, writtenAt } of balls) {
      times.set(seq, [...(times.get(seq) ?? []), arrivedAt]);
      verdict.slowestMs = Math.max(verdict.slowestMs, arrivedAt + clockAheadMs - writtenAt);
    }
  }
  for (const each of times.values()) {
    verdict.spreadMs = Math.max(verdict.spreadMs, Math.max(...each) - Math.min(...each));
  }
  return verdict;
}

/** Compares clocks: the server's answer was written about halfway through the round trip. */
export function clockAhead(serverNow: number, sentAt: number, receivedAt: number): number {
  return serverNow - (sentAt + receivedAt) / 2;
}
