import { and, desc, eq, gt, sql } from "drizzle-orm";
import {
  bucketForRuns,
  hasOverStarted,
  scorePrediction,
  type Bucket,
  type InningsNumber,
  type InningsState,
  type LeaderboardEntry,
  type Prediction,
  type PredictionResultMessage,
} from "@krikbuzz/shared";
import type { Db, DbOrTx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { matches, predictions, users } from "../db/schema";
import { conflict, matchNotFound } from "../errors";

export interface PredictionInput {
  innings: InningsNumber;
  over: number;
  bucket: Bucket;
}

/**
 * Saves a prediction for the current round.
 *
 * `FOR SHARE` on the match row conflicts with the `FOR UPDATE` in `bowlNextBall`, so this check and
 * insert happen entirely before the over's first ball or entirely after it, never during it.
 * Fans do not block each other, because shared locks do not conflict.
 */
export async function createPrediction(
  db: Db,
  userId: string,
  matchId: string,
  input: PredictionInput,
): Promise<Prediction> {
  try {
    return await db.transaction(async (tx) => {
      const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("share");
      if (!match) throw matchNotFound();
      if (hasOverStarted(match.state, input.innings, input.over)) {
        throw conflict("over_locked", "This over has already started. Predict a later one.");
      }
      const [row] = await tx
        .insert(predictions)
        .values({ userId, matchId, round: match.round, ...input })
        .returning();
      return toPrediction(row!);
    });
  } catch (error) {
    // The unique constraint decides, so two requests at the same moment cannot both succeed.
    if (isUniqueViolation(error)) {
      throw conflict("already_predicted", "You have already predicted this over.");
    }
    throw error;
  }
}

/**
 * Called inside the ball transaction. When the ball ends an over, scores that over's predictions.
 * When it ends an innings, also voids predictions for overs that will never be bowled.
 */
export async function settlePredictions(
  tx: DbOrTx,
  matchId: string,
  round: number,
  innings: InningsState,
): Promise<PredictionResultMessage | null> {
  const over = innings.overs.at(-1)!;
  if (!over.complete && !innings.complete) return null;

  const inThisInnings = and(
    eq(predictions.matchId, matchId),
    eq(predictions.round, round),
    eq(predictions.innings, innings.number),
    // Only pending rows change, so nothing can be settled twice.
    eq(predictions.status, "pending"),
  );
  const points = sql<number>`CASE ${predictions.bucket}
    WHEN '0-5' THEN ${scorePrediction("0-5", over.runs)}::int
    WHEN '6-10' THEN ${scorePrediction("6-10", over.runs)}::int
    ELSE ${scorePrediction("11+", over.runs)}::int END`;
  await tx
    .update(predictions)
    .set({ status: "settled", points, actualRuns: over.runs, settledAt: new Date() })
    .where(and(inThisInnings, eq(predictions.over, over.over)));
  if (innings.complete) {
    await tx
      .update(predictions)
      .set({ status: "void", settledAt: new Date() })
      .where(and(inThisInnings, gt(predictions.over, over.over)));
  }
  return {
    type: "prediction_result",
    matchId,
    round,
    innings: innings.number,
    over: over.over,
    runs: over.runs,
    bucket: bucketForRuns(over.runs),
  };
}

/** Most points, then most exact predictions, then whoever reached that score first. */
export async function getLeaderboard(db: DbOrTx, matchId: string, limit = 50): Promise<LeaderboardEntry[]> {
  const points = sql<number>`COALESCE(SUM(${predictions.points}), 0)::int`;
  const correct = sql<number>`(COUNT(*) FILTER (WHERE ${predictions.points} = 10))::int`;
  const reachedAt = sql`MAX(${predictions.settledAt}) FILTER (WHERE ${predictions.points} > 0)`;
  const rows = await db
    .select({ userId: users.id, name: users.name, points, correct })
    .from(predictions)
    .innerJoin(users, eq(users.id, predictions.userId))
    .where(and(eq(predictions.matchId, matchId), sql`${predictions.status} <> 'void'`))
    .groupBy(users.id, users.name)
    // When one over takes two fans to the same score, the earlier prediction wins.
    .orderBy(
      desc(points),
      desc(correct),
      sql`${reachedAt} ASC NULLS LAST`,
      sql`MIN(${predictions.createdAt})`,
    )
    .limit(limit);
  return rows.map((row, index) => ({ rank: index + 1, ...row }));
}

export async function getUserPredictions(db: Db, userId: string, matchId: string): Promise<Prediction[]> {
  const rows = await db
    .select()
    .from(predictions)
    .where(and(eq(predictions.userId, userId), eq(predictions.matchId, matchId)))
    .orderBy(desc(predictions.createdAt))
    .limit(50);
  return rows.map(toPrediction);
}

function toPrediction(row: typeof predictions.$inferSelect): Prediction {
  return {
    id: row.id,
    round: row.round,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket,
    status: row.status,
    points: row.points,
    actualRuns: row.actualRuns,
    createdAt: row.createdAt.toISOString(),
  };
}
