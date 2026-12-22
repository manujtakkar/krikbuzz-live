import type { Lease } from "../infra/lease";
import type { Logger } from "../logger";
import type { NotDueYet } from "./bowling";

/** How often the loop wakes to renew the lease, or to try to take it over. */
const HEARTBEAT_MS = 1_000;
const RETRY_AFTER_ERROR_MS = 500;

/**
 * Bowls a ball every `intervalMs`, for ever. The schedule is based on the time of the last ball in
 * the database, not on a local clock, so restarts, takeovers and admin balls never cause a long gap.
 */
export class MatchRunner {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private current: Promise<void> = Promise.resolve();
  private nextBallAt = 0;

  constructor(
    private readonly bowl: (minGapMs: number) => Promise<{ ball: { ts: number } } | NotDueYet>,
    private readonly lease: Lease,
    private readonly intervalMs: number,
    private readonly log: Logger,
  ) {}

  start(): void {
    this.running = true;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    await this.current;
    await this.lease.release().catch(() => {});
  }

  private schedule(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.current = this.tick().then((delay) => this.schedule(delay));
    }, delayMs);
  }

  /** Does one step and returns how long to wait. It never throws, so the loop cannot stop. */
  private async tick(): Promise<number> {
    try {
      if (!(await this.holdsLease())) return HEARTBEAT_MS;
      if (Date.now() >= this.nextBallAt) {
        const result = await this.bowl(this.intervalMs);
        this.nextBallAt = "ball" in result ? result.ball.ts + this.intervalMs : Date.now() + result.waitMs;
      }
      return Math.min(HEARTBEAT_MS, Math.max(0, this.nextBallAt - Date.now()));
    } catch (error) {
      this.log.error({ err: error }, "Could not bowl a ball; trying again");
      return RETRY_AFTER_ERROR_MS;
    }
  }

  /**
   * If Redis is down, carry on as if we hold the lease. That is safe: the minimum gap is checked
   * inside the locked transaction, so two runners still cannot bowl two balls at once.
   */
  private async holdsLease(): Promise<boolean> {
    try {
      return await this.lease.hold();
    } catch (error) {
      this.log.warn({ err: error }, "Lease check failed; relying on the database lock");
      return true;
    }
  }
}
