import { setTimeout as sleep } from "node:timers/promises";
import { and, eq } from "drizzle-orm";
import {
  applyBall,
  createMatchState,
  MATCH_SCRIPTS,
  nextDelivery,
  type BallMessage,
  type CommentaryMessage,
  type CommentarySource,
} from "@krikbuzz/shared";
import type { AiCache } from "../ai/cache";
import {
  ballFacts,
  BATCH_SIZE,
  factsKey,
  templateLine,
  writeCommentary,
  type BallFacts,
} from "../ai/commentary";
import type { Llm } from "../ai/llm";
import type { Db } from "../db/client";
import { balls } from "../db/schema";
import type { Lease } from "../infra/lease";
import type { Logger } from "../logger";
import { inningsFacts, writeSummary } from "./inningsSummary";

/** Balls that may wait for a live call. More than this get a template at once. */
const MAX_QUEUE = 5;
const LIVE_TIMEOUT_MS = 8_000;
const WARM_TIMEOUT_MS = 45_000;

export interface CommentaryDeps {
  db: Db;
  llm: Llm;
  cache: AiCache;
  log: Logger;
  publish(message: CommentaryMessage): Promise<void>;
  /** Shortest time between live calls, to stay inside free-tier limits. */
  liveGapMs?: number;
}

/** Adds commentary to balls that have already been broadcast. Nothing here can delay a ball. */
export class CommentaryService {
  private queue: { ball: BallMessage; facts: BallFacts }[] = [];
  private isDraining = false;
  private isWarming = false;
  private isStopped = false;
  private lastLiveCallAt = 0;

  constructor(private readonly deps: CommentaryDeps) {}

  async onBall(ball: BallMessage): Promise<void> {
    const facts = ballFacts(ball);
    const cached = await this.deps.cache.get(factsKey(facts));
    if (typeof cached === "string") return this.save(ball, cached, "ai");
    // Say something true at once. An AI line replaces it when one has passed the checks.
    await this.save(ball, templateLine(facts, ball.seq), "template");
    // While warming, the next batch will cover this script, so a live call would be wasted.
    const canAsk =
      this.deps.llm.isAvailable("commentary") && !this.isWarming && this.queue.length < MAX_QUEUE;
    if (!canAsk) return;
    this.queue.push({ ball, facts });
    if (!this.isDraining) await this.drain();
  }

  stop(): void {
    this.isStopped = true;
  }

  /** Sends everything that is waiting in one call, then looks again. */
  private async drain(): Promise<void> {
    this.isDraining = true;
    try {
      while (this.queue.length > 0 && !this.isStopped) {
        const wait = this.lastLiveCallAt + (this.deps.liveGapMs ?? 15_000) - Date.now();
        if (wait > 0) await sleep(wait);
        const batch = this.queue.splice(0);
        this.lastLiveCallAt = Date.now();
        const lines = await this.write(
          batch.map(({ facts }) => facts),
          LIVE_TIMEOUT_MS,
        );
        for (const [index, { ball }] of batch.entries()) {
          if (lines[index]) await this.save(ball, lines[index], "ai");
        }
      }
    } finally {
      this.isDraining = false;
    }
  }

  /** Writes and caches lines. Returns null for each ball that has to keep its template. */
  private async write(facts: BallFacts[], timeoutMs: number): Promise<(string | null)[]> {
    try {
      const lines = await writeCommentary(this.deps.llm, facts, timeoutMs);
      for (const [index, line] of lines.entries()) {
        if (line) await this.deps.cache.set(factsKey(facts[index]!), line);
      }
      return lines;
    } catch (error) {
      this.deps.log.warn({ err: error }, "AI commentary failed; using templates");
      return facts.map(() => null);
    }
  }

  private async save(ball: BallMessage, text: string, source: CommentarySource): Promise<void> {
    const { db, publish } = this.deps;
    await db
      .update(balls)
      .set({ commentary: text, commentarySource: source })
      .where(and(eq(balls.matchId, ball.matchId), eq(balls.seq, ball.seq)));
    await publish({ type: "commentary", matchId: ball.matchId, ballSeq: ball.seq, text, source });
  }

  /**
   * Writes lines for every scripted ball that has none, 20 per call, starting with `firstScript`,
   * and then the innings summaries. Stops early when the provider or budget runs out. Returns how
   * many balls are covered.
   */
  async warm(
    options: {
      firstScript?: number;
      pauseMs?: number;
      lease?: Lease;
      onProgress?: (done: number) => void;
    } = {},
  ): Promise<{ total: number; cached: number }> {
    const { llm, cache } = this.deps;
    const facts = scriptedFacts(options.firstScript ?? 0);
    const missing = await cache.findMissing([...facts.keys()]);
    const todo = [...facts].filter(([key]) => missing.has(key)).map(([, value]) => value);
    let cached = facts.size - todo.length;
    this.isWarming = true;
    try {
      for (let start = 0; start < todo.length && !this.isStopped; start += BATCH_SIZE) {
        if (!llm.isAvailable("commentary")) break;
        if (options.lease && !(await options.lease.hold())) break;
        const lines = await this.write(todo.slice(start, start + BATCH_SIZE), WARM_TIMEOUT_MS);
        cached += lines.filter(Boolean).length;
        options.onProgress?.(cached);
        if (options.pauseMs) await sleep(options.pauseMs, undefined, { ref: false });
      }
      for (const { innings, state } of playScripts(options.firstScript ?? 0)) {
        if (innings.complete && !this.isStopped) await writeSummary(this.deps, inningsFacts(innings, state));
      }
    } finally {
      this.isWarming = false;
    }
    return { total: facts.size, cached };
  }
}

/** Plays all four scripts, starting with the given one. Yields every ball and the state after it. */
function* playScripts(firstScript: number) {
  for (let offset = 0; offset < MATCH_SCRIPTS.length; offset++) {
    const script = MATCH_SCRIPTS[(firstScript + offset) % MATCH_SCRIPTS.length]!;
    let state = createMatchState(script.battingFirstTeamId);
    while (state.status === "live") {
      const ball = nextDelivery(state, script.seed);
      state = applyBall(state, ball);
      yield { ball, state, innings: state.innings[ball.innings - 1]! };
    }
  }
}

/** The facts for every scripted ball, by cache key. */
export function scriptedFacts(firstScript: number): Map<string, BallFacts> {
  const facts = new Map<string, BallFacts>();
  for (const { ball } of playScripts(firstScript)) {
    const value = ballFacts(ball);
    facts.set(factsKey(value), value);
  }
  return facts;
}
