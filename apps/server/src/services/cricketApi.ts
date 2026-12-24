import { eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client";
import { cricketAnswers } from "../db/schema";

const ADDRESS = "https://api.cricapi.com/v1/";
const TIMEOUT_MS = 8_000;
const DAY_MS = 24 * 60 * 60_000;
/** After an error, the provider is left alone for a while. */
const RETRY_MS = 60_000;
/** A question that the plan does not include is not worth asking again soon. */
const REFUSED_MS = 6 * 60 * 60_000;
/** The part of the remaining requests that the list of scores may use. The pages share the rest. */
const LIST_SHARE = 0.6;
/** Kept back, because the provider may count a little differently. */
const SPARE = 3;

const envelope = z.object({
  status: z.string(),
  reason: z.string().optional(),
  data: z.unknown().optional(),
  info: z.object({ hitsToday: z.number().optional(), hitsLimit: z.number().optional() }).optional(),
});

export interface Answer {
  /** Null when the provider refused this question. */
  data: unknown;
  fetchedAt: number;
}
interface Usage {
  day: number;
  used: number;
  limit: number;
}

/**
 * Asks CricketData as seldom as possible. Every answer is stored, so all fans share it and a restart costs
 * nothing. When the requests of the day are used up, the last answers stay.
 */
export class CricketApi {
  private readonly answers = new Map<string, Answer>();
  private readonly asking = new Map<string, Promise<Answer | null>>();
  private readonly failedAt = new Map<string, number>();
  private usage: Usage | null = null;

  constructor(
    private readonly key: string | undefined,
    private readonly db: Db,
    private readonly log: Pick<FastifyBaseLogger, "warn">,
    private readonly dailyLimit: number,
    private readonly load: typeof fetch = fetch,
  ) {}

  get isConnected(): boolean {
    return Boolean(this.key);
  }

  /** What is stored, however old it is. Never asks the provider. */
  async stored(question: string): Promise<Answer | null> {
    const known = this.answers.get(question);
    if (known) return known;
    const [row] = await this.db.select().from(cricketAnswers).where(eq(cricketAnswers.key, question));
    if (!row) return null;
    const answer = { data: row.body, fetchedAt: row.fetchedAt };
    this.remember(question, answer);
    return answer;
  }

  /** The answer to `path?params`, asked again only when the stored one is older than `freshMs`. */
  async ask(
    path: string,
    params: Record<string, string>,
    options: { freshMs: number; isList?: boolean },
    now = Date.now(),
  ): Promise<Answer | null> {
    const question = `${path}?${new URLSearchParams(params)}`;
    const stored = await this.stored(question);
    const freshMs = stored?.data === null ? REFUSED_MS : options.freshMs;
    if (stored && now - stored.fetchedAt < freshMs) return stored;
    if (!this.key || now - (this.failedAt.get(question) ?? -Infinity) < RETRY_MS) return stored;
    const running = this.asking.get(question);
    if (running) return running;
    const work = this.fetch(question, options.isList ?? false, now)
      .then((answer) => answer ?? stored)
      .finally(() => this.asking.delete(question));
    this.asking.set(question, work);
    return work;
  }

  /** Spreads the requests that are left over the rest of the day. */
  async listGapMs(now = Date.now()): Promise<number> {
    const { used, limit } = await this.today(now);
    const left = Math.floor((limit - used - SPARE) * LIST_SHARE);
    const rest = DAY_MS - (now % DAY_MS);
    return left > 0 ? Math.max(45_000, Math.ceil(rest / left)) : rest;
  }

  private async fetch(question: string, isList: boolean, now: number): Promise<Answer | null> {
    const usage = await this.today(now);
    const left = usage.limit - usage.used - SPARE;
    // Late in the day fewer requests are needed for the list, so the pages may use more.
    const reserved = isList ? 0 : usage.limit * 0.35 * (1 - (now % DAY_MS) / DAY_MS);
    if (left <= reserved) return null;
    usage.used += 1;
    try {
      const url = `${ADDRESS}${question}&apikey=${encodeURIComponent(this.key!)}`;
      const response = await this.load(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const { status, reason = "", data, info } = envelope.parse(await response.json());
      if (info?.hitsToday !== undefined) usage.used = Math.max(usage.used, info.hitsToday);
      if (info?.hitsLimit) usage.limit = Math.min(this.dailyLimit, info.hitsLimit);
      if (status !== "success" && /limit|block|exceed/i.test(reason)) usage.used = usage.limit;
      await this.save("usage", { data: usage, fetchedAt: now });
      if (status !== "success" && /limit|block|exceed|try again/i.test(reason)) throw new Error("Busy");
      const answer = { data: status === "success" ? (data ?? null) : null, fetchedAt: now };
      await this.save(question, answer);
      return answer;
    } catch (error) {
      this.failedAt.set(question, now);
      // The address has the key in it, so the error itself is not logged.
      this.log.warn(
        { problem: error instanceof Error ? error.name : "unknown", question: question.split("?")[0] },
        "CricketData did not answer",
      );
      return null;
    }
  }

  private async today(now: number): Promise<Usage> {
    this.usage ??= ((await this.stored("usage"))?.data as Usage | undefined) ?? null;
    const day = Math.floor(now / DAY_MS);
    // The limit of the environment always counts, so a new one works after a restart.
    if (this.usage?.day !== day) this.usage = { day, used: 0, limit: this.dailyLimit };
    this.usage.limit = Math.min(this.usage.limit, this.dailyLimit);
    return this.usage;
  }

  private async save(question: string, answer: Answer): Promise<void> {
    this.remember(question, answer);
    const row = { body: answer.data ?? null, fetchedAt: answer.fetchedAt };
    if (row.body === null) return;
    await this.db
      .insert(cricketAnswers)
      .values({ key: question, ...row })
      .onConflictDoUpdate({ target: cricketAnswers.key, set: row });
  }

  private remember(question: string, answer: Answer): void {
    if (this.answers.size >= 300) this.answers.delete(this.answers.keys().next().value!);
    this.answers.set(question, answer);
  }
}
