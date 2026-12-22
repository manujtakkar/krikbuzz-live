import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  formatOvers,
  getPlayer,
  getTeam,
  runRate,
  totalExtras,
  type CommentarySource,
  type InningsState,
  type InningsSummaryMessage,
  type MatchState,
} from "@krikbuzz/shared";
import type { AiCache } from "../ai/cache";
import { findUnknown } from "../ai/check";
import { ENGLISH_WORDS } from "../ai/englishWords";
import type { GuardLog } from "../ai/guardLog";
import { parseJsonReply, type Llm } from "../ai/llm";
import type { Db } from "../db/client";
import { inningsSummaries } from "../db/schema";
import type { Logger } from "../logger";

export interface InningsFacts {
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  fours: number;
  sixes: number;
  extras: number;
  topBatter: { name: string; runs: number; balls: number };
  topBowler: { name: string; wickets: number; runs: number };
  bestOver: { over: number; runs: number };
  /** Set after the first innings. */
  target: number | null;
  /** Set after the second innings. */
  result: string | null;
}

export function inningsFacts(innings: InningsState, state: MatchState): InningsFacts {
  const sum = (pick: (card: InningsState["batters"][number]) => number) =>
    innings.batters.reduce((total, card) => total + pick(card), 0);
  const batter = topBatter(innings);
  const bowler = topBowler(innings);
  const bestOver = [...innings.overs].sort((a, b) => b.runs - a.runs)[0]!;
  return {
    battingTeam: getTeam(innings.battingTeamId).name,
    bowlingTeam: getTeam(innings.bowlingTeamId).name,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
    runRate: Number(runRate(innings.runs, innings.legalBalls).toFixed(2)),
    fours: sum((card) => card.fours),
    sixes: sum((card) => card.sixes),
    extras: totalExtras(innings),
    topBatter: { name: getPlayer(batter.playerId).name, runs: batter.runs, balls: batter.balls },
    topBowler: { name: getPlayer(bowler.playerId).name, wickets: bowler.wickets, runs: bowler.runs },
    bestOver: { over: bestOver.over, runs: bestOver.runs },
    target: innings.number === 1 ? state.target : null,
    result: innings.number === 2 ? (state.result?.text ?? null) : null,
  };
}

/** Most runs, then fewest balls. */
export function topBatter(innings: InningsState): InningsState["batters"][number] {
  return [...innings.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]!;
}

/** Most wickets, then fewest runs. */
export function topBowler(innings: InningsState): InningsState["bowlers"][number] {
  return [...innings.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]!;
}

const summarySchema = z.object({
  summary: z.string().trim().min(20).max(400),
  highlights: z.array(z.string().trim().min(5).max(160)).length(3),
});
type Summary = z.output<typeof summarySchema>;

/** Safe words that make sense for an innings, besides those that are safe for one ball. */
const INNINGS_WORDS = `
innings match chase target overs over wickets wicket fours sixes extras boundaries balls rate top scorer highest
most expensive best bowlers batters figures finished finishes ended closed posted reached led leading headed
topped included includes featured yielded leaving returned economical per an team side after thanks were`;
const FIRST_INNINGS_WORDS = "first set sets setting need needs needing";
const RESULT_WORDS =
  "second won win wins winning victory lost beat defeat sealed secured defended chased short";
const listOf = (words: string) => words.trim().split(/\s+/);

const SYSTEM_PROMPT = `You summarise one innings of a T20 cricket match for a scores app.
You get the facts as JSON. Use only those facts.
- Use no number, name, record or event that is not in the facts. Do not calculate new numbers.
- Write numbers as digits.
- "summary": 1 or 2 sentences. "highlights": exactly 3 short sentences, each about a different fact.
A program refuses every text with a word it does not know. Besides names and numbers, it knows only:
${listOf(`${INNINGS_WORDS} ${FIRST_INNINGS_WORDS} ${RESULT_WORDS}`).join(" ")} ${[...ENGLISH_WORDS.safe].join(" ")}
Reply with only this JSON: {"summary": "...", "highlights": ["...", "...", "..."]}`;

/** The same rule as for commentary: known words, and the names and numbers from the facts. */
export function findSummaryProblem({ summary, highlights }: Summary, facts: InningsFacts): string | null {
  const names = [facts.battingTeam, facts.bowlingTeam, facts.topBatter.name, facts.topBowler.name];
  const known = new Set([
    ...ENGLISH_WORDS.safe,
    ...listOf(INNINGS_WORDS),
    ...listOf(facts.result === null ? FIRST_INNINGS_WORDS : RESULT_WORDS),
    ...(facts.wickets === 10 ? ["all", "out", "bowled"] : []),
    ...names.flatMap((name) => name.toLowerCase().split(" ")),
  ]);
  const numbers = new Set([...JSON.stringify(facts).matchAll(/\d+(?:\.\d+)?/g)].map(Number));
  for (const text of [summary, ...highlights]) {
    // "160/7" and "the 5th over" are numbers from the facts too. "To win" is an aim, not a result.
    const spelled = ENGLISH_WORDS.normalise(text)
      .replace(/\bto win\b/g, "")
      .replace(/(\d)\/(?=\d)/g, "$1 ")
      .replace(/(\d)(?:st|nd|rd|th)\b/g, "$1");
    const allowed = {
      isKnown: (word: string) => known.has(word),
      numbers,
      numberWords: ENGLISH_WORDS.numbers,
    };
    const problem = findUnknown(spelled, allowed);
    if (problem) return problem;
  }
  return null;
}

export function templateSummary(facts: InningsFacts): Summary {
  const { topBatter: batter, topBowler: bowler, bestOver } = facts;
  const ending = facts.result ?? `${facts.bowlingTeam} need ${facts.target} to win`;
  return {
    summary: `${facts.battingTeam} finished on ${facts.runs}/${facts.wickets} in ${facts.overs} overs. ${ending}.`,
    highlights: [
      `${batter.name} top-scored with ${batter.runs} off ${batter.balls} balls.`,
      `${bowler.name} was the pick of the bowlers with ${bowler.wickets}/${bowler.runs}.`,
      `Over ${bestOver.over} was the most expensive, going for ${bestOver.runs}.`,
    ],
  };
}

interface WriterDeps {
  llm: Llm;
  cache: AiCache;
  guard: GuardLog;
  log: Logger;
}

export interface SummaryDeps extends WriterDeps {
  db: Db;
  publish(message: InningsSummaryMessage): Promise<void>;
}

/** A busy model or a full minute limit has usually cleared by then. */
const TRY_AGAIN_AFTER_MS = 90_000;

/** Stores and broadcasts a summary. If only a template was possible, the AI gets a second chance. */
export async function summariseInnings(
  deps: SummaryDeps,
  matchId: string,
  round: number,
  innings: InningsState,
  state: MatchState,
): Promise<void> {
  const facts = inningsFacts(innings, state);

  async function save(summary: Summary, source: CommentarySource): Promise<void> {
    await deps.db
      .insert(inningsSummaries)
      .values({ matchId, round, innings: innings.number, ...summary, source })
      .onConflictDoUpdate({
        target: [inningsSummaries.matchId, inningsSummaries.round, inningsSummaries.innings],
        set: { ...summary, source },
      });
    await deps.publish({
      type: "innings_summary",
      matchId,
      round,
      innings: innings.number,
      ...summary,
      source,
    });
  }

  const written = await writeSummary(deps, facts);
  if (written) return save(written, "ai");
  await save(templateSummary(facts), "template");
  await sleep(TRY_AGAIN_AFTER_MS, undefined, { ref: false });
  const later = await writeSummary(deps, facts);
  if (later) await save(later, "ai");
}

const summaryKey = (facts: InningsFacts) =>
  `summary:${createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 32)}`;

/** A summary written earlier, if it still passes the check. */
export async function storedSummary(cache: AiCache, facts: InningsFacts): Promise<Summary | null> {
  const stored = summarySchema.safeParse(await cache.get(summaryKey(facts)));
  return stored.success && findSummaryProblem(stored.data, facts) === null ? stored.data : null;
}

/** Cache, then the model with one retry. Returns null when only a template is left. */
export async function writeSummary(
  { llm, cache, guard, log }: WriterDeps,
  facts: InningsFacts,
): Promise<Summary | null> {
  const stored = await storedSummary(cache, facts);
  if (stored) return stored;
  for (let attempt = 1; attempt <= 2 && llm.isAvailable("summary"); attempt++) {
    try {
      const answer = await llm.complete({
        purpose: "summary",
        system: SYSTEM_PROMPT,
        user: JSON.stringify(facts),
        maxTokens: 400,
        timeoutMs: 10_000,
      });
      const summary = summarySchema.parse(parseJsonReply(answer));
      const problem = findSummaryProblem(summary, facts);
      if (!problem) {
        await cache.set(summaryKey(facts), summary);
        return summary;
      }
      const text = [summary.summary, ...summary.highlights].join(" ");
      const about = `${facts.battingTeam} innings, ${facts.runs}/${facts.wickets}`;
      guard.add({ purpose: "summary", text, problem, about });
    } catch (error) {
      log.warn({ err: error, attempt }, "AI innings summary failed");
    }
  }
  return null;
}

/** The newest summaries first: at most the last two rounds. */
export async function getSummaries(db: Db, matchId: string): Promise<InningsSummaryMessage[]> {
  const rows = await db
    .select()
    .from(inningsSummaries)
    .where(eq(inningsSummaries.matchId, matchId))
    .orderBy(desc(inningsSummaries.round), desc(inningsSummaries.innings))
    .limit(4);
  return rows.map(({ createdAt: _createdAt, ...row }) => ({ type: "innings_summary", ...row }));
}
