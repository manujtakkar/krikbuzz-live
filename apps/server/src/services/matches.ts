import { and, asc, desc, eq, gt, gte, lt, lte, min } from "drizzle-orm";
import {
  ballLabel,
  formatBallNumber,
  formatOvers,
  getPlayer,
  MATCHES,
  type BallMessage,
  type InningsNumber,
  type MatchScore,
  type StateMessage,
} from "@krikbuzz/shared";
import type { Db, DbOrTx } from "../db/client";
import { balls, matches } from "../db/schema";
import { matchNotFound } from "../errors";
import { sourceOf } from "./ballSources";

/** Balls read per query when streaming history. */
export const PAGE_SIZE = 500;

export type MatchRow = typeof matches.$inferSelect;
export type BallRow = typeof balls.$inferSelect;

/** Creates a match at ball zero. Does nothing if it already exists, so restarts resume. */
export async function ensureMatch(db: Db, id: string, title: string): Promise<void> {
  const state = sourceOf(id).firstState(1);
  await db.insert(matches).values({ id, title, state }).onConflictDoNothing();
}

export async function getMatch(db: DbOrTx, id: string): Promise<MatchRow> {
  const [match] = await db.select().from(matches).where(eq(matches.id, id));
  if (!match) throw matchNotFound();
  return match;
}

/** Cheap existence check that throws a 404. */
export async function requireMatch(db: DbOrTx, id: string): Promise<void> {
  const [match] = await db.select({ id: matches.id }).from(matches).where(eq(matches.id, id));
  if (!match) throw matchNotFound();
}

/**
 * The matches of this version of the app, in their fixed order. During a deployment, the next version may
 * already have stored a match that this one does not know.
 */
export async function listMatches(db: Db): Promise<MatchRow[]> {
  const rows = await db.select().from(matches);
  return MATCHES.flatMap(({ id }) => rows.filter((row) => row.id === id));
}

/**
 * Where `since=0` starts: just before the first ball of the previous match. A viewer who has nothing
 * gets one or two matches, not days of history. The start only moves when a new match begins, so
 * everyone who joins around the same time gets the same balls.
 */
export async function startForNewViewer(db: DbOrTx, matchId: string): Promise<number> {
  const { round } = await getMatch(db, matchId);
  const [first] = await db
    .select({ seq: min(balls.seq) })
    .from(balls)
    .where(and(eq(balls.matchId, matchId), gte(balls.round, round - 1)));
  return (first?.seq ?? 1) - 1;
}

/** Every ball of one match, or of one innings of it, oldest first. */
export async function getRoundBalls(
  db: Db,
  matchId: string,
  round: number,
  innings?: InningsNumber,
): Promise<BallMessage[]> {
  const rows = await db
    .select()
    .from(balls)
    .where(
      and(
        eq(balls.matchId, matchId),
        eq(balls.round, round),
        innings === undefined ? undefined : eq(balls.innings, innings),
      ),
    )
    .orderBy(asc(balls.seq));
  return rows.map(toBallMessage);
}

/** Balls with `since < seq < before`, oldest first, at most one page. */
export async function getBallsAfter(
  db: DbOrTx,
  matchId: string,
  since: number,
  options: { before?: number; limit?: number } = {},
): Promise<BallMessage[]> {
  const rows = await db
    .select()
    .from(balls)
    .where(
      and(
        eq(balls.matchId, matchId),
        gt(balls.seq, since),
        options.before === undefined ? undefined : lt(balls.seq, options.before),
      ),
    )
    .orderBy(asc(balls.seq))
    .limit(options.limit ?? PAGE_SIZE);
  return rows.map(toBallMessage);
}

/** The most recent balls, oldest first. */
export async function getLastBalls(db: Db, matchId: string, count: number): Promise<BallMessage[]> {
  const rows = await db
    .select()
    .from(balls)
    .where(eq(balls.matchId, matchId))
    .orderBy(desc(balls.seq))
    .limit(count);
  return rows.reverse().map(toBallMessage);
}

/**
 * Deletes every ball up to and including `upTo`. The scorecard does not need them, because the match
 * row has it. A fan who was away for longer starts at the oldest ball that is left.
 */
export async function forgetOldBalls(db: Db, matchId: string, upTo: number): Promise<void> {
  if (upTo > 0) await db.delete(balls).where(and(eq(balls.matchId, matchId), lte(balls.seq, upTo)));
}

export function toMatchScore({ id, state }: MatchRow): MatchScore {
  return {
    id,
    score: state.innings.map((innings) => ({
      innings: innings.number,
      teamId: innings.battingTeamId,
      runs: innings.runs,
      wickets: innings.wickets,
      overs: formatOvers(innings.legalBalls),
    })),
    target: state.target,
    result: state.result?.text ?? null,
  };
}

export function toStateMessage(match: MatchRow): StateMessage {
  return {
    type: "state",
    matchId: match.id,
    title: match.title,
    round: match.round,
    lastSeq: match.lastSeq,
    state: match.state,
  };
}

export function toBallMessage(row: BallRow): BallMessage {
  const nameOf = (id: string | null) => (id ? getPlayer(id).name : null);
  const wicket = row.wicketKind
    ? {
        kind: row.wicketKind,
        playerOutId: row.playerOutId!,
        ...(row.fielderId ? { fielderId: row.fielderId } : {}),
      }
    : null;
  return {
    type: "ball",
    seq: row.seq,
    matchId: row.matchId,
    round: row.round,
    innings: row.innings,
    over: row.over,
    ballInOver: row.ballInOver,
    ballNumber: formatBallNumber(row),
    ts: row.ts,
    battingTeamId: row.battingTeamId,
    strikerId: row.strikerId,
    nonStrikerId: row.nonStrikerId,
    bowlerId: row.bowlerId,
    batter: getPlayer(row.strikerId).name,
    nonStriker: getPlayer(row.nonStrikerId).name,
    bowler: getPlayer(row.bowlerId).name,
    batRuns: row.batRuns,
    boundary: row.boundary,
    extraType: row.extraType,
    extraRuns: row.extraRuns,
    runs: row.batRuns + row.extraRuns,
    freeHit: row.freeHit,
    label: ballLabel({ ...row, wicket }),
    wicket,
    playerOut: nameOf(row.playerOutId),
    fielder: nameOf(row.fielderId),
    score: {
      runs: row.scoreRuns,
      wickets: row.scoreWickets,
      legalBalls: row.scoreLegalBalls,
      overs: formatOvers(row.scoreLegalBalls),
    },
    shot: row.stroke && { stroke: row.stroke, zone: row.zone },
    commentary: row.commentary,
    commentarySource: row.commentarySource,
    commentaryHi: row.commentaryHi,
    commentaryHiSource: row.commentaryHiSource,
  };
}
