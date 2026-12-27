import { setTimeout as sleep } from "node:timers/promises";
import { and, eq } from "drizzle-orm";
import {
  applyBall,
  shortNameOf,
  type BallMessage,
  type CommentaryMessage,
  type CommentarySource,
} from "@krikbuzz/shared";
import { ballFacts, factsKey, olderKeys, type BallFacts } from "../ai/ballFacts";
import type { AiCache } from "../ai/cache";
import {
  BATCH_SIZE,
  writeCommentary,
  writeLines,
  type Job,
  type OnRejected,
  type Result,
  type Voice,
} from "../ai/commentary";
import { ENGLISH } from "../ai/english";
import type { GuardLog } from "../ai/guardLog";
import { HINDI } from "../ai/hindi";
import type { Llm } from "../ai/llm";
import type { Db } from "../db/client";
import { balls } from "../db/schema";
import type { Lease } from "../infra/lease";
import type { Logger } from "../logger";
import type { Round } from "./ballSources";
import { inningsFacts, storedSummary, writeSummary } from "./inningsSummary";

/** Balls that may wait for a live call. More than this get a template at once. */
const MAX_QUEUE = 5;
const LIVE_TIMEOUT_MS = 8_000;
const WARM_TIMEOUT_MS = 45_000;
/** After this many failures a ball keeps its template, so hopeless ones cannot use up the budget. */
const MAX_FAILURES = 3;
/**
 * `warm` looks at every ball of every round. In one go that held up the server for up to 2 seconds, and with
 * it the next ball. So it lets everything else go first after this many balls.
 */
const STEP = 5;
const breathe = () => new Promise((resolve) => setImmediate(resolve));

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
  private isStopped = false;
  private lastLiveCallAt = 0;
  /**
   * Balls that `warm` looks after. They never get a live call, because that covers about 5 balls and
   * `warm` 20. Live calls once used up every day's limit this way, before any Hindi line was written.
   */
  private readonly scripted = new Set<string>();
  /** How often the model wrote no acceptable line for a ball, by cache key. */
  private readonly failures = new Map<string, number>();

  constructor(private readonly deps: CommentaryDeps) {}

  async onBall(ball: BallMessage): Promise<void> {
    const facts = ballFacts(ball);
    // Say something true at once: a stored AI line, or else a template.
    const [english, hindi] = await Promise.all([
      this.lineFor(ENGLISH, facts, ball.seq),
      this.lineFor(HINDI, facts, ball.seq),
    ]);
    await this.save(ball, english, hindi);
    if (english.source === "ai" || this.queue.length >= MAX_QUEUE) return;
    if (!this.deps.llm.isAvailable("commentary") || !this.isWorthAsking(ENGLISH, facts)) return;
    if (this.scripted.has(factsKey("en", facts))) return;
    this.queue.push({ ball, facts, hindi });
    if (!this.isDraining) await this.drain();
  }

  /** Lines for the balls of a finished match: the stored ones, and templates where there are none. */
  async fill(balls: BallMessage[]): Promise<BallMessage[]> {
    const facts = balls.map(ballFacts);
    const keysOf = (voice: Voice, each: BallFacts) => [
      factsKey(voice.language, each),
      ...olderKeys(voice.language, each),
    ];
    const stored = await this.deps.cache.getMany(
      facts.flatMap((each) => [...keysOf(ENGLISH, each), ...keysOf(HINDI, each)]),
    );
    const lineFor = (voice: Voice, each: BallFacts, variant: number): Line => {
      const text = keysOf(voice, each)
        .map((key) => stored.get(key))
        .find((line) => isGoodLine(line, voice, each));
      return text !== undefined
        ? { text: text as string, source: "ai" }
        : { text: voice.template(each, variant), source: "template" };
    };
    return balls.map((ball, index) => {
      const english = lineFor(ENGLISH, facts[index]!, ball.seq);
      const hindi = lineFor(HINDI, facts[index]!, ball.seq);
      return {
        ...ball,
        commentary: english.text,
        commentarySource: english.source,
        commentaryHi: hindi.text,
        commentaryHiSource: hindi.source,
      };
    });
  }

  /** Stored lines are checked again here, so a stricter rule works at once on everything we have. */
  private async lineFor(voice: Voice, facts: BallFacts, variant: number): Promise<Line> {
    for (const key of [factsKey(voice.language, facts), ...olderKeys(voice.language, facts)]) {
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

  /** Lines for balls that are being played now. Null for each ball that has to keep its template. */
  private async write(voice: Voice, facts: BallFacts[], timeoutMs: number): Promise<(string | null)[]> {
    const { llm, log } = this.deps;
    try {
      const lines = await writeCommentary(llm, voice, facts, timeoutMs, this.onRejected);
      for (const [index, line] of lines.entries()) {
        if (line) await this.store(voice, facts[index]!, line);
        else this.countFailure(voice, facts[index]!);
      }
      return lines;
    } catch (error) {
      log.warn({ err: error }, "AI commentary failed; using templates");
      return facts.map(() => null);
    }
  }

  private store(voice: Voice, facts: BallFacts, line: string): Promise<void> {
    return this.deps.cache.set(factsKey(voice.language, facts), line);
  }

  private countFailure(voice: Voice, facts: BallFacts): void {
    const key = factsKey(voice.language, facts);
    this.failures.set(key, (this.failures.get(key) ?? 0) + 1);
  }

  private isWorthAsking(voice: Voice, facts: BallFacts): boolean {
    return (this.failures.get(factsKey(voice.language, facts)) ?? 0) < MAX_FAILURES;
  }

  /** Keeps a refused line as evidence of what the check stopped. */
  private readonly onRejected: OnRejected = (line, problem, facts) =>
    this.deps.guard.add({ purpose: "commentary", text: line, problem, about: describe(facts) });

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
   * Prepares the lines and summaries for these rounds, in both languages. It skips what is stored and
   * still passes the check, and stops early when the budget runs out. Returns how many balls have a line
   * in the latest style, out of how many.
   */
  async warm(rounds: Round[], options: WarmOptions = {}): Promise<{ total: number; stored: number }> {
    const plan: { round: Round; voice: Voice; balls: Map<string, BallFacts> }[] = [];
    for (const round of rounds) {
      const facts: BallFacts[] = [];
      for (const { ball } of playRound(round)) {
        facts.push(ballFacts(ball));
        if (facts.length % STEP === 0) await breathe();
      }
      for (const voice of [HINDI, ENGLISH]) {
        plan.push({ round, voice, balls: byKey(voice.language, facts) });
        await breathe();
      }
    }
    for (const { balls } of plan) for (const key of balls.keys()) this.scripted.add(key);

    // A ball without any AI line is more urgent than one whose line is only in an older style.
    for (const { round, voice, balls } of plan) {
      await this.warmLines(voice, balls, options, olderKeys);
      if (voice === ENGLISH) await this.warmSummaries(round, options);
    }
    const progress = { total: 0, stored: 0 };
    for (const { voice, balls } of plan) {
      progress.total += balls.size;
      progress.stored += await this.warmLines(voice, balls, options);
    }
    return progress;
  }

  /**
   * Writes the missing lines of one round in one language, 20 per call. A refused line goes back to
   * the end of the queue with the reason, so every call is a full one and the model learns why.
   * `alsoGood` names other places where a line may be stored. Returns how many lines are stored now.
   */
  private async warmLines(
    voice: Voice,
    all: Map<string, BallFacts>,
    options: WarmOptions,
    alsoGood: typeof olderKeys = () => [],
  ): Promise<number> {
    const places = [...all].map(([key, facts]) => ({
      facts,
      keys: [key, ...alsoGood(voice.language, facts)],
    }));
    const known = await this.deps.cache.getMany(places.flatMap(({ keys }) => keys));
    const missing: typeof places = [];
    for (const [index, place] of places.entries()) {
      if (!place.keys.some((key) => isGoodLine(known.get(key), voice, place.facts))) missing.push(place);
      if (index % STEP === 0) await breathe();
    }
    const queue = missing.flatMap(({ facts }): Job[] =>
      this.isWorthAsking(voice, facts) ? [{ facts }] : [],
    );
    let written = 0;
    while (queue.length > 0 && (await this.mayContinue(options))) {
      const batch = queue.splice(0, BATCH_SIZE);
      let results: Result[];
      try {
        results = await writeLines(this.deps.llm, voice, batch, WARM_TIMEOUT_MS, this.onRejected);
      } catch (error) {
        this.deps.log.warn({ err: error }, "Could not prepare commentary; trying again later");
        break;
      }
      for (const [index, result] of results.entries()) {
        const { facts } = batch[index]!;
        if ("line" in result) {
          await this.store(voice, facts, result.line);
          written += 1;
          continue;
        }
        this.countFailure(voice, facts);
        if (this.isWorthAsking(voice, facts)) queue.push({ facts, refused: result.refused });
      }
      await rest(options);
    }
    if (written > 0)
      this.deps.log.info({ language: voice.language, written }, "Commentary was written by AI");
    return all.size - missing.length + written;
  }

  private async warmSummaries(round: Round, options: WarmOptions): Promise<void> {
    for (const { innings, state } of playRound(round)) {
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
  /** Rest between calls, to stay inside free-tier limits. */
  pauseMs?: number;
  /** Lets only one instance do this work. */
  lease?: Lease;
}

const rest = ({ pauseMs }: WarmOptions) => sleep(pauseMs ?? 0, undefined, { ref: false });

const isGoodLine = (stored: unknown, voice: Voice, facts: BallFacts): stored is string =>
  typeof stored === "string" && voice.findProblem(stored, facts) === null;

/** One line about a ball for the guard log, such as "0.4 Talekar v Bhotkar: FOUR". */
const describe = ({ ball, batter, bowler, outcome }: BallFacts) =>
  `${ball} ${shortNameOf(bowler)} to ${shortNameOf(batter)}: ${outcome}`;

/** Plays one round to the end. Yields every ball and the state after it. */
function* playRound({ source, number }: Round) {
  let state = source.firstState(number);
  while (state.status === "live") {
    const ball = source.nextBall(state, number);
    state = applyBall(state, ball);
    yield { ball, state, innings: state.innings[ball.innings - 1]! };
  }
}

/** The facts for every ball of one round, by cache key. */
export function roundFacts(language: Voice["language"], round: Round): Map<string, BallFacts> {
  return byKey(
    language,
    [...playRound(round)].map(({ ball }) => ballFacts(ball)),
  );
}

const byKey = (language: Voice["language"], facts: BallFacts[]) =>
  new Map(facts.map((value) => [factsKey(language, value), value]));
