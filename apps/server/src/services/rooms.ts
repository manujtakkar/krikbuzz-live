import { randomInt } from "node:crypto";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { nextPredictableOver, type Room } from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { predictions, roomMembers, rooms, users } from "../db/schema";
import { conflict, HttpError } from "../errors";
import { getMatch, requireMatch } from "./matches";

/** Without letters and digits that look alike on a projector, such as O and 0. */
const LETTERS = "ACDEFGHJKLMNPQRTUVWXY34679";
const CODE_LENGTH = 5;
/** A full lecture hall. It also keeps the ranking a list that a screen can show. */
export const MAX_MEMBERS = 200;

export async function createRoom(db: Db, matchId: string): Promise<string> {
  await requireMatch(db, matchId);
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    try {
      await db.insert(rooms).values({ code, matchId });
      return code;
    } catch (error) {
      // Somebody has this code already. There are eleven million others.
      if (!isUniqueViolation(error)) throw error;
    }
  }
}

export async function requireRoom(db: Db, code: string): Promise<{ code: string; matchId: string }> {
  const [room] = await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase()));
  if (!room) throw new HttpError(404, "room_not_found", "No room has this code. Check it and try again.");
  return room;
}

/** Joining twice changes nothing. */
export async function joinRoom(db: Db, code: string, userId: string): Promise<void> {
  await db.insert(roomMembers).values({ code, userId }).onConflictDoNothing();
}

/** Asked before a guest gets an account, so a full room leaves no accounts behind. */
export async function requirePlace(db: Db, code: string): Promise<void> {
  const members = await db.$count(roomMembers, eq(roomMembers.code, code));
  if (members >= MAX_MEMBERS) throw conflict("room_full", "This room is full.");
}

export async function getRoom(db: Db, wanted: string): Promise<Room> {
  const { code, matchId } = await requireRoom(db, wanted);
  const match = await getMatch(db, matchId);
  const next = nextPredictableOver(match.state);

  const points = sql<number>`COALESCE(SUM(${predictions.points}), 0)::int`;
  const correct = sql<number>`(COUNT(*) FILTER (WHERE ${predictions.points} = 10))::int`;
  const reachedAt = sql`MAX(${predictions.settledAt}) FILTER (WHERE ${predictions.points} > 0)`;
  const isNext = next
    ? sql`${predictions.round} = ${match.round} AND ${predictions.innings} = ${next.innings} AND ${predictions.over} = ${next.over}`
    : sql`FALSE`;
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      points,
      correct,
      hasCalled: sql<boolean>`COALESCE(BOOL_OR(${isNext}), FALSE)`,
    })
    .from(roomMembers)
    .innerJoin(users, eq(users.id, roomMembers.userId))
    .leftJoin(
      predictions,
      and(
        eq(predictions.userId, roomMembers.userId),
        eq(predictions.matchId, matchId),
        gte(predictions.createdAt, roomMembers.joinedAt),
        sql`${predictions.status} <> 'void'`,
      ),
    )
    .where(eq(roomMembers.code, code))
    .groupBy(users.id, users.name, roomMembers.joinedAt)
    .orderBy(desc(points), desc(correct), sql`${reachedAt} ASC NULLS LAST`, asc(roomMembers.joinedAt));

  return {
    code,
    matchId,
    ranking: rows.map(({ hasCalled: _, ...row }, index) => ({ rank: index + 1, ...row })),
    next: next && { ...next, called: rows.filter((row) => row.hasCalled).map((row) => row.userId) },
  };
}
