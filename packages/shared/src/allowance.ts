/** Allows `count` uses in any period of `windowMs`. More than that is refused, not delayed. */
export class Allowance {
  private readonly usedAt: number[];

  constructor(
    count: number,
    private readonly windowMs: number,
  ) {
    this.usedAt = Array.from({ length: count }, () => -Infinity);
  }

  isLeft(now: number): boolean {
    // The oldest use must have left the period before there is room for a new one.
    return now - this.usedAt[0]! >= this.windowMs;
  }

  use(now: number): void {
    this.usedAt.shift();
    this.usedAt.push(now);
  }
}
