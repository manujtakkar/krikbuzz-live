import { sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { aiUsage } from "../db/schema";

/** Counts AI requests per UTC day in the database, so all instances share one limit. */
export class DailyBudget {
  private spentOn: string | null = null;

  constructor(
    private readonly db: Db,
    private readonly limit: number,
  ) {}

  /** A quick local answer that avoids a query when today's budget is known to be gone. */
  get isSpent(): boolean {
    return this.limit === 0 || this.spentOn === today();
  }

  /** Takes one request from today's budget. The database checks and counts in a single statement. */
  async take(): Promise<boolean> {
    if (this.isSpent) return false;
    const day = today();
    const rows = await this.db
      .insert(aiUsage)
      .values({ day, requests: 1 })
      .onConflictDoUpdate({
        target: aiUsage.day,
        set: { requests: sql`${aiUsage.requests} + 1` },
        setWhere: sql`${aiUsage.requests} < ${this.limit}`,
      })
      .returning();
    if (rows.length === 0) this.spentOn = day;
    return rows.length > 0;
  }
}

const today = () => new Date().toISOString().slice(0, 10);
