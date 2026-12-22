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
  type MatchScript,
} from "@krikbuzz/shared";
import { ballFacts, factsKey, olderKey, surname, type BallFacts } from "../ai/ballFacts";
import type { AiCache } from "../ai/cache";
import { BATCH_SIZE, writeCommentary, type Voice } from "../ai/commentary";
import { ENGLISH } from "../ai/english";
import type { GuardLog } from "../ai/guardLog";
import { HINDI } from "../ai/hindi";
import type { Llm } from "../ai/llm";
import type { Db } from "../db/client";
import { balls } from "../db/schema";
import type { Lease } from "../infra/lease";
import type { Logger } from "../logger";
import { inningsFacts, storedSummary, writeSummary } from "./inningsSummary";

/** Balls that may wait for a live call. More than this get a template at once. */
const MAX_QUEUE = 5;
const LIVE_TIMEOUT_MS = 8_000;
const WARM_TIMEOUT_MS = 45_000;

export interface CommentaryDeps {
  db: Db;
  llm: Llm;
  cache: AiCache;
  guard: GuardLog;
  log: Logger;
  publish(message: CommentaryMessage): Promise<void>;
  /** Shortest time between live calls, to stay inside free-tier limits. */
  liveGapMs?: number;
}

interface Line {
  text: string;
  source: CommentarySource;
}

/** Adds commentary to balls that have already been broadcast. Nothing here can delay a ball. */
export class CommentaryService {
  private queue: { ball: BallMessage; facts: BallFacts; hindi: Line }[] = [];
  private isDraining = false;
  private isWarming = false;
  private isStopped = false;
  private lastLiveCallAt = 0;

  constructor(private readonly deps: CommentaryDeps) {}

  async onBall(ball: BallMessage): Promise<void> {
    const facts = ballFacts(ball);
    // Say something true at once: a stored AI line, or else a template.
    const [english, hindi] = await Promise.all([
      this.lineFor(ENGLISH, facts, ball.seq),
      this.lineFor(HINDI, facts, ball.seq),
    ]);
    await this.save(ball, english, hindi);
    // An English AI line replaces the template when one has passed the check. While warming, the next
    // batch will cover this script, so a live call would be wasted.
    const canAsk =
      this.deps.llm.isAvailable("commentary") && !this.isWarming && this.queue.length < MAX_QUEUE;
    if (english.source === "ai" || !canAsk) return;
    this.queue.push({ ball, facts, hindi });
    if (!this.isDraining) await this.drain();
  }

  /** Stored lines are checked again here, so a stricter rule works at once on everything we have. */
  private async lineFor(voice: Voice, facts: BallFacts, variant: number): Promise<Line> {
    const keys = [factsKey(voice.language, facts), ...(voice.language === "en" ? [olderKey(facts)] : [])];
    for (const key of keys) {
      const stored = await this.deps.cache.get(key);
      if (isGoodLine(stored, voice, facts)) return { text: stored, source: "ai" };
    }
    return { text: voice.template(facts, variant), source: "template" };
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
        const facts = batch.map((each) => each.facts);
        const lines = await this.write(ENGLISH, facts, LIVE_TIMEOUT_MS);
        for (const [index, { ball, hindi }] of batch.entries()) {
          if (lines[index]) await this.save(ball, { text: lines[index], source: "ai" }, hindi);
        }
      }
    } finally {
      this.isDraining = false;
    }
  }

  /** Writes and caches lines. Returns null for each ball that has to keep its template. */
  private async write(voice: Voice, facts: BallFacts[], timeoutMs: number): Promise<(string | null)[]> {
    const { llm, cache, guard, log } = this.deps;
    try {
      const lines = await writeCommentary(llm, voice, facts, timeoutMs, (line, problem, about) =>
        guard.add({ purpose: "commentary", text: line, problem, about: describe(about) }),
      );
      for (const [index, line] of lines.entries()) {
        if (line) await cache.set(factsKey(voice.language, facts[index]!), line);
      }
      return lines;
    } catch (error) {
      log.warn({ err: error }, "AI commentary failed; using templates");
      return facts.map(() => null);
    }
  }

  private async save(ball: BallMessage, english: Line, hindi: Line): Promise<void> {
    const { db, publish } = this.deps;
    await db
      .update(balls)
      .set({
        commentary: english.text,
        commentarySource: english.source,
        commentaryHi: hindi.text,
        commentaryHiSource: hindi.source,
      })
      .where(and(eq(balls.matchId, ball.matchId), eq(balls.seq, ball.seq)));
    await publish({
      type: "commentary",
      matchId: ball.matchId,
      ballSeq: ball.seq,
      text: english.text,
      source: english.source,
      textHi: hindi.text,
      sourceHi: hindi.source,
    });
  }

  /**
   * Prepares the lines in both languages and the summaries for all four scripts, starting with the one
   * being played. It skips what is stored and still passes the check, and stops early when the budget
   * runs out. Returns how many lines are stored, out of how many.
   */
  async warm(options: WarmOptions = {}): Promise<{ total: number; stored: number }> {
    this.isWarming = true;
    const progress = { total: 0, stored: 0 };
    try {
      for (let offset = 0; offset < MATCH_SCRIPTS.length; offset++) {
        const script = MATCH_SCRIPTS[((options.firstScript ?? 0) + offset) % MATCH_SCRIPTS.length]!;
        for (const voice of [ENGLISH, HINDI]) {
          const { total, stored } = await this.warmLines(voice, script, options);
          progress.total += total;
          progress.stored += stored;
          options.onProgress?.(progress.stored, progress.total);
        }
        await this.warmSummaries(script, options);
      }
      return progress;
    } finally {
      this.isWarming = false;
    }
  }

  /** Writes the missing lines of one script in one language, 20 per call. */
  private async warmLines(voice: Voice, script: MatchScript, options: WarmOptions) {
    const facts = scriptedFacts(voice.language, script);
    const known = await this.deps.cache.getMany([...facts.keys()]);
    const todo = [...facts]
      .filter(([key, value]) => !isGoodLine(known.get(key), voice, value))
      .map(([, value]) => value);
    let stored = facts.size - todo.length;
    for (let start = 0; start < todo.length; start += BATCH_SIZE) {
      if (!(await this.mayContinue(options))) break;
      const lines = await this.write(voice, todo.slice(start, start + BATCH_SIZE), WARM_TIMEOUT_MS);
      stored += lines.filter(Boolean).length;
      await rest(options);
    }
    return { total: facts.size, stored };
  }

  private async warmSummaries(script: MatchScript, options: WarmOptions): Promise<void> {
    for (const { innings, state } of playScript(script)) {
      if (!innings.complete) continue;
      const facts = inningsFacts(innings, state);
      if (await storedSummary(this.deps.cache, facts)) continue;
      if (!(await this.mayContinue(options))) return;
      await writeSummary(this.deps, facts);
      await rest(options);
    }
  }

  /** False when the app is closing, the limit is reached, or another instance has taken over. */
  private async mayContinue({ lease }: WarmOptions): Promise<boolean> {
    if (this.isStopped || !this.deps.llm.isAvailable("commentary")) return false;
    return lease ? lease.hold() : true;
  }
}

interface WarmOptions {
  /** Index of the script being played now, so its balls are covered first. */
  firstScript?: number;
  /** Rest between calls, to stay inside free-tier limits. */
  pauseMs?: number;
  /** Lets only one instance do this work. */
  lease?: Lease;
  onProgress?: (stored: number, total: number) => void;
}

const rest = ({ pauseMs }: WarmOptions) => sleep(pauseMs ?? 0, undefined, { ref: false });

const isGoodLine = (stored: unknown, voice: Voice, facts: BallFacts): stored is string =>
  typeof stored === "string" && voice.findProblem(stored, facts) === null;

/** One line about a ball for the guard log, such as "0.4 Talekar v Bhotkar: FOUR". */
const describe = ({ ball, batter, bowler, outcome }: BallFacts) =>
  `${ball} ${surname(bowler)} to ${surname(batter)}: ${outcome}`;

/** Plays one script to the end. Yields every ball and the state after it. */
function* playScript({ seed, battingFirstTeamId }: MatchScript) {
  let state = createMatchState(battingFirstTeamId);
  while (state.status === "live") {
    const ball = nextDelivery(state, seed);
    state = applyBall(state, ball);
    yield { ball, state, innings: state.innings[ball.innings - 1]! };
  }
}

/** The facts for every ball of one script, by cache key. */
export function scriptedFacts(language: Voice["language"], script: MatchScript): Map<string, BallFacts> {
  const facts = [...playScript(script)].map(({ ball }) => ballFacts(ball));
  return new Map(facts.map((value) => [factsKey(language, value), value]));
}
