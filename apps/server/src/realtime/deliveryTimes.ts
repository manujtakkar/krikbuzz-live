const KEEP = 200;

/** How long the newest balls took from the start of their transaction until every socket had them. */
export class DeliveryTimes {
  private times: number[] = [];

  add(ms: number): void {
    this.times = [...this.times.slice(1 - KEEP), ms];
  }

  report() {
    const sorted = [...this.times].sort((a, b) => a - b);
    const at = (share: number) => sorted[Math.ceil(sorted.length * share) - 1] ?? null;
    return { balls: sorted.length, medianMs: at(0.5), p95Ms: at(0.95), maxMs: at(1) };
  }
}
