import { count, desc } from "drizzle-orm";
import type { Db } from "../db/client";
import { aiCache, aiRejections } from "../db/schema";
import type { Logger } from "../logger";

export interface Rejection {
  purpose: "commentary" | "summary";
  /** What the model wrote. It was never shown to fans. */
  text: string;
  /** Why it was refused, such as `number 54`. */
  problem: string;
  /** The ball or innings it was about. */
  about: string;
}

/** Keeps every AI line that failed the check, so anyone can see the guard at work. */
export class GuardLog {
  constructor(
    private readonly db: Db,
    private readonly log: Logger,
  ) {}

  /** Nothing waits for this, and a failure here must not lose any commentary. */
  add(rejection: Rejection): void {
    this.db
      .insert(aiRejections)
      .values({ ...rejection, text: rejection.text.slice(0, 500) })
      .catch((error: unknown) => this.log.warn({ err: error }, "Could not store a rejected AI line"));
  }

  async report(limit = 20) {
    const [latest, [refused], [accepted]] = await Promise.all([
      this.db.select().from(aiRejections).orderBy(desc(aiRejections.id)).limit(limit),
      this.db.select({ count: count() }).from(aiRejections),
      this.db.select({ count: count() }).from(aiCache),
    ]);
    return { accepted: accepted!.count, refused: refused!.count, latest };
  }
}
