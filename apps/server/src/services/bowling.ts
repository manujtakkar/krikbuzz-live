import { eq } from "drizzle-orm";
import {
  applyBall,
  currentInnings,
  type BallMessage,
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
import { toBallMessage } from "./matches";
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

    const [row] = await tx
      .insert(balls)
      .values({
        matchId,
        seq,
        round,
        innings: delivery.innings,
        over: delivery.over,
        ballInOver: delivery.ballInOver,
        battingTeamId: currentInnings(before).battingTeamId,
        strikerId: delivery.strikerId,
        nonStrikerId: delivery.nonStrikerId,
        bowlerId: delivery.bowlerId,
        batRuns: delivery.batRuns,
        boundary: delivery.boundary,
        extraType: delivery.extraType,
        extraRuns: delivery.extraRuns,
        freeHit: delivery.freeHit,
        wicketKind: delivery.wicket?.kind,
        playerOutId: delivery.wicket?.playerOutId,
        fielderId: delivery.wicket?.fielderId,
        stroke: delivery.shot?.stroke,
        zone: delivery.shot?.zone,
        scoreRuns: innings.runs,
        scoreWickets: innings.wickets,
        scoreLegalBalls: innings.legalBalls,
        ts: now,
      })
      .returning();
    const settled = await settlePredictions(tx, matchId, round, innings);
    await tx
      .update(matches)
      .set({ round, lastSeq: seq, state, lastBallAt: now })
      .where(eq(matches.id, matchId));

    return { ball: toBallMessage(row!), state, innings, settled };
  });
}
