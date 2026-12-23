import { eq, sql, sum } from "drizzle-orm";
import type { Db } from "../db/client";
import { aiUsage } from "../db/schema";
import type { RateLimiter } from "../infra/rateLimiter";
import type { LlmRequest } from "./llm";

export interface QuotaLimits {
  perMinute: number;
  perDay: number;
  /** Daily requests that only moderation and Ask may use, because a fan is waiting for those. */
  reservedPerDay: number;
}

type Group = "fans" | "background";

const groupOf = (purpose: LlmRequest["purpose"]): Group =>
  purpose === "moderation" || purpose === "ask" ? "fans" : "background";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A new day can begin at any moment, so a closed gate is tried again after this long. */
const LOOK_AGAIN_MS = 5 * MINUTE_MS;

/**
 * The one gate in front of every request to an AI provider. All features share its limit per minute and per
 * day.
 * Commentary and summaries run in the background, so they get at most half of each minute and never
 * the reserved part of the day.
 *
 * The rate limiter decides, which means Redis when there is one, so all instances share the limits.
 * The database keeps a second count per day, which survives a restart and an emptied Redis.
 */
export class AiQuota {
  /** Avoids asking again while the answer is known to be no. */
  private readonly blockedUntil: Record<Group, number> = { fans: 0, background: 0 };

  constructor(
    private readonly provider: string,
    private readonly db: Db,
    private readonly limiter: RateLimiter,
    private readonly limits: QuotaLimits,
  ) {}

  isOpen(purpose: LlmRequest["purpose"]): boolean {
    const group = groupOf(purpose);
    return this.dailyLimit(group) > 0 && this.blockedUntil[group] <= Date.now();
  }

  /** Counts one request. Returns false, and the request must not be sent, when a limit is reached. */
  async take(purpose: LlmRequest["purpose"]): Promise<boolean> {
    if (!this.isOpen(purpose)) return false;
    const group = groupOf(purpose);
    const { perMinute, perDay } = this.limits;
    const isBackground = group === "background";
    // Named after the day, so the count starts again when the provider's does and not 24 hours later.
    const day = quotaDay();
    const windows = [
      ...(isBackground
        ? [{ key: "minute:background", max: Math.ceil(perMinute / 2), windowMs: MINUTE_MS }]
        : []),
      { key: "minute", max: perMinute, windowMs: MINUTE_MS },
      ...(isBackground
        ? [{ key: `day:${day}:background`, max: this.dailyLimit(group), windowMs: DAY_MS }]
        : []),
      { key: `day:${day}`, max: perDay, windowMs: DAY_MS },
    ];
    for (const { key, max, windowMs } of windows) {
      const result = await this.limiter.hit(`ai:${this.provider}:${key}`, { max, windowMs });
      if (!result.allowed) return this.block(group, result.retryAfterMs);
    }
    return (await this.countInDatabase(group)) || this.block(group, LOOK_AGAIN_MS);
  }

  private dailyLimit(group: Group): number {
    const { perDay, reservedPerDay } = this.limits;
    return group === "fans" ? perDay : Math.max(0, perDay - reservedPerDay);
  }

  private block(group: Group, forMs: number): false {
    this.blockedUntil[group] = Date.now() + Math.min(forMs, LOOK_AGAIN_MS);
    return false;
  }

  /** Checks and counts in a single statement, so two instances cannot both take the last request. */
  private async countInDatabase(group: Group): Promise<boolean> {
    const isBackground = group === "background";
    const background = isBackground ? 1 : 0;
    const rows = await this.db
      .insert(aiUsage)
      .values({ day: quotaDay(), provider: this.provider, requests: 1, background })
      .onConflictDoUpdate({
        target: [aiUsage.day, aiUsage.provider],
        set: {
          requests: sql`${aiUsage.requests} + 1`,
          background: sql`${aiUsage.background} + ${background}::int`,
        },
        setWhere: sql`${aiUsage.requests} < ${this.limits.perDay} AND (${!isBackground} OR ${aiUsage.background} < ${this.dailyLimit("background")})`,
      })
      .returning();
    return rows.length > 0;
  }
}

/** AI requests since the daily limit was last reset, over all providers and instances. */
export async function requestsToday(db: Db): Promise<number> {
  const [row] = await db
    .select({ requests: sum(aiUsage.requests).mapWith(Number) })
    .from(aiUsage)
    .where(eq(aiUsage.day, quotaDay()));
  return row?.requests ?? 0;
}

/** Google resets the Gemini daily limit at midnight Pacific time. This locale prints YYYY-MM-DD. */
export function quotaDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}
