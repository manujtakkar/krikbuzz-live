import { eq } from "drizzle-orm";
import {
  applyBall,
  type BallMessage,
  type Delivery,
  type ForcedOutcome,
  type InningsState,
  type MatchState,
  type PredictionResultMessage,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { takeMatch } from "../db/locks";
import { balls, matches } from "../db/schema";
import { matchNotFound } from "../errors";
import { sourceOf } from "./ballSources";
import { toBallMessage, type BallRow } from "./matches";
import { settlePredictions } from "./predictions";

export interface BowlOptions {
  /** Chosen by an admin. Without it the source of the balls decides. */
  outcome?: ForcedOutcome;
  /** Timer only: do nothing if another ball was bowled more recently than this. */
  minGapMs?: number;
}

export interface BowledBall {
  ball: BallMessage;
  /** Match state after the ball. */
  state: MatchState;
  /** The innings the ball belongs to, which may just have ended. */
  innings: InningsState;
  /** Set when the ball ended an over or innings, so predictions were settled. */
  settled: PredictionResultMessage | null;
}

/** Returned instead of a ball when `minGapMs` has not passed yet. */
export interface NotDueYet {
  waitMs: number;
}

/**
 * Bowls one ball in one transaction. `takeMatch` makes every writer wait its turn, so any instance
 * can call this at any time and `seq` still has no gaps or duplicates.
 * The caller publishes the ball only after this returns, when it is safely committed.
 */
export async function bowlNextBall(
  db: Db,
  matchId: string,
  options: BowlOptions = {},
): Promise<BowledBall | NotDueYet> {
  return db.transaction(async (tx) => {
    await takeMatch(tx, matchId);
    const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
    if (!match) throw matchNotFound();

    const source = sourceOf(matchId);
    // A finished match rolls into the next round.
    const isNewRound = match.state.status === "complete";
    const round = isNewRound ? match.round + 1 : match.round;

    const now = Date.now();
    const sinceLastBall = now - match.lastBallAt;
    const gapMs = options.minGapMs && Math.max(options.minGapMs, isNewRound ? source.restMs : 0);
    if (gapMs && sinceLastBall >= 0 && sinceLastBall < gapMs) return { waitMs: gapMs - sinceLastBall };
    const before = isNewRound ? source.firstState(round) : match.state;

    const delivery = source.nextBall(before, round, options.outcome);
    const state = applyBall(before, delivery);
    const innings = state.innings[delivery.innings - 1]!;
    const seq = match.lastSeq + 1;

    const row = toBallRow({ matchId, seq, round, ts: now }, delivery, innings);
    await tx.insert(balls).values(row);
    const settled = await settlePredictions(tx, matchId, round, innings);
    await tx
      .update(matches)
      .set({ round, lastSeq: seq, state, lastBallAt: now })
      .where(eq(matches.id, matchId));

    return { ball: toBallMessage(row), state, innings, settled };
  });
}

/** How a delivery is stored. `innings` is its innings with this ball counted. */
export function toBallRow(
  where: Pick<BallRow, "matchId" | "seq" | "round" | "ts">,
  delivery: Delivery,
  innings: InningsState,
): BallRow {
  const { shot, wicket, ...ball } = delivery;
  return {
    ...where,
    ...ball,
    battingTeamId: innings.battingTeamId,
    wicketKind: wicket?.kind ?? null,
    playerOutId: wicket?.playerOutId ?? null,
    fielderId: wicket?.fielderId ?? null,
    stroke: shot?.stroke ?? null,
    zone: shot?.zone ?? null,
    direction: delivery.direction ?? null,
    scoreRuns: innings.runs,
    scoreWickets: innings.wickets,
    scoreLegalBalls: innings.legalBalls,
    commentary: null,
    commentarySource: null,
    commentaryHi: null,
    commentaryHiSource: null,
  };
}
