import { and, asc, desc, eq, gt, gte, lt, lte, min } from "drizzle-orm";
import {
  ballLabel,
  formatBallNumber,
  formatOvers,
  getPlayer,
  MATCHES,
  type BallMessage,
  type InningsNumber,
  type StateMessage,
} from "@krikbuzz/shared";
import type { Db, DbOrTx } from "../db/client";
import { balls, matches } from "../db/schema";
import { matchNotFound } from "../errors";
import { sourceOf } from "./ballSources";

/** Balls read per query when filling a gap. */
const PAGE_SIZE = 500;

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

/** About two hours of a match with a ball every 2.5 seconds. */
const REPLAY_REACH = 3_000;

/**
 * Where a replay starts for a client that has every ball up to `since`. That is `since` itself, unless the
 * client was away for hours or never had a ball. The demo match never ends, so such a client gets the match
 * before this one and this one, from their first ball. All of a week would take it minutes, and hold up the
 * live match for everybody.
 */
export async function replayFrom(
  db: DbOrTx,
  match: Pick<MatchRow, "id" | "round" | "lastSeq">,
  since: number,
  reach = REPLAY_REACH,
): Promise<number> {
  if (since >= match.lastSeq - reach) return since;
  const [row] = await db
    .select({ first: min(balls.seq) })
    .from(balls)
    .where(and(eq(balls.matchId, match.id), gte(balls.round, match.round - 1)));
  return Math.max(since, (row?.first ?? 1) - 1);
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
 * Deletes the balls up to and including `upTo`, oldest first and at most `atOnce` of them. The scorecard does
 * not need them, because the match row has it. Postgres logs all that it deletes, so days of balls in one go
 * could fill the small disk that this is meant to keep free. What is left goes after the next innings.
 */
export async function forgetOldBalls(db: Db, matchId: string, upTo: number, atOnce = 5_000): Promise<void> {
  if (upTo <= 0) return;
  const [row] = await db
    .select({ first: min(balls.seq) })
    .from(balls)
    .where(eq(balls.matchId, matchId));
  const last = Math.min(upTo, (row?.first ?? 1) + atOnce - 1);
  await db.delete(balls).where(and(eq(balls.matchId, matchId), lte(balls.seq, last)));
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
    ...(row.direction && { direction: row.direction }),
    commentary: row.commentary,
    commentarySource: row.commentarySource,
    commentaryHi: row.commentaryHi,
    commentaryHiSource: row.commentaryHiSource,
  };
}
