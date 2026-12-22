import { and, asc, desc, eq, gt, lt } from "drizzle-orm";
import {
  ballLabel,
  createMatchState,
  formatBallNumber,
  formatOvers,
  getPlayer,
  scriptForRound,
  type BallMessage,
  type StateMessage,
} from "@krikbuzz/shared";
import type { Db, DbOrTx } from "../db/client";
import { balls, matches } from "../db/schema";
import { matchNotFound } from "../errors";

export const DEMO_MATCH_ID = "demo";
/** Balls read per query when streaming history. */
export const PAGE_SIZE = 500;

export type MatchRow = typeof matches.$inferSelect;
export type BallRow = typeof balls.$inferSelect;

/** Creates a match at ball zero. Does nothing if it already exists, so restarts resume. */
export async function ensureMatch(db: Db, id: string, title: string): Promise<void> {
  const state = createMatchState(scriptForRound(1).battingFirstTeamId);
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

export async function listMatches(db: Db): Promise<MatchRow[]> {
  return db.select().from(matches).orderBy(asc(matches.id));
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
    commentary: row.commentary,
    commentarySource: row.commentarySource,
  };
}
