import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { aiCache } from "../db/schema";

/** Validated AI output by facts hash: in memory first, then in the database. */
export class AiCache {
  private readonly memory = new Map<string, unknown>();

  constructor(private readonly db: Db) {}

  async get(key: string): Promise<unknown> {
    if (this.memory.has(key)) return this.memory.get(key);
    const [row] = await this.db.select().from(aiCache).where(eq(aiCache.key, key));
    if (row) this.memory.set(key, row.value);
    return row?.value;
  }

  async set(key: string, value: unknown): Promise<void> {
    this.memory.set(key, value);
    await this.db.insert(aiCache).values({ key, value }).onConflictDoNothing();
  }

  async findMissing(keys: string[]): Promise<Set<string>> {
    const rows = await this.db.select({ key: aiCache.key }).from(aiCache).where(inArray(aiCache.key, keys));
    const known = new Set(rows.map((row) => row.key));
    return new Set(keys.filter((key) => !known.has(key)));
  }
}
