import type { Lease } from "../infra/lease";
import type { Logger } from "../logger";
import type { NotDueYet } from "./bowling";

/** How often the loop wakes to renew the lease, or to take it over. */
const HEARTBEAT_MS = 500;
/** A stalled Redis must not hold up the next ball. */
const LEASE_CHECK_LIMIT_MS = 300;
const RETRY_AFTER_ERROR_MS = 500;
/** When the leader dies, its lease still has up to 2 seconds to run. A ball that is this late does not wait. */
const STAND_IN_AFTER_MS = 300;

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
    private readonly matchId: string,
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
      const isLeader = await this.holdsLease();
      if (Date.now() >= this.nextBallAt) {
        const result = await this.bowl(this.intervalMs + (isLeader ? 0 : STAND_IN_AFTER_MS));
        this.nextBallAt = "ball" in result ? result.ball.ts + this.intervalMs : Date.now() + result.waitMs;
      }
      return Math.min(HEARTBEAT_MS, Math.max(0, this.nextBallAt - Date.now()));
    } catch (error) {
      this.log.error({ err: error, matchId: this.matchId }, "Could not bowl a ball; trying again");
      return RETRY_AFTER_ERROR_MS;
    }
  }

  /**
   * If Redis is down or slow, carry on as if we hold the lease. That is as safe as standing in: the minimum
   * gap is checked inside the locked transaction, so two runners cannot bowl two balls at once.
   */
  private async holdsLease(): Promise<boolean> {
    let limit: NodeJS.Timeout | undefined;
    const tooSlow = new Promise<never>((_, reject) => {
      limit = setTimeout(() => reject(new Error("The lease check took too long")), LEASE_CHECK_LIMIT_MS);
    });
    try {
      return await Promise.race([this.lease.hold(), tooSlow]);
    } catch (error) {
      this.log.warn({ err: error }, "Lease check failed; relying on the database lock");
      return true;
    } finally {
      clearTimeout(limit);
    }
  }
}
