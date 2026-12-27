import { sql } from "drizzle-orm";
import type { DbOrTx } from "./client";

/** Keeps these locks apart from any other advisory lock in the same database. */
const MATCH = 1;
/** Until the end of this transaction. */
const NO_WAIT_FOR_DISK = sql`set_config('synchronous_commit', 'off', true)`;

/**
 * Who may change a match, and when. The next ball needs the match alone. Predictions share it, so
 * fans never wait for each other. Both let go when their transaction ends.
 *
 * These are advisory locks because those queue: whoever comes after a waiting ball waits behind it.
 * Row locks do not. We measured 40 fans predicting nonstop on Postgres: with `FOR SHARE` on the match
 * row new predictions kept slipping past the ball, which waited up to 2.3 seconds. Now it waits 5 ms.
 *
 * Whoever has a lock also does not wait for the disk of Postgres when it commits (`synchronous_commit`). The
 * disk of a small host sometimes stops for seconds. That held up the ball itself, or the ball behind a
 * prediction. The data is on the disk less than a second later. Only a crash of Postgres itself in that moment
 * could lose it, and never leave it half written.
 *
 * Read the match in a new statement after this one. A statement sees the data from when it began, so
 * reading in the same statement could return the match from before the lock.
 */
export async function takeMatch(tx: DbOrTx, matchId: string): Promise<void> {
  await tx.execute(
    sql`SELECT ${NO_WAIT_FOR_DISK}, pg_advisory_xact_lock(${MATCH}::int, hashtext(${matchId}))`,
  );
}

export async function shareMatch(tx: DbOrTx, matchId: string): Promise<void> {
  await tx.execute(
    sql`SELECT ${NO_WAIT_FOR_DISK}, pg_advisory_xact_lock_shared(${MATCH}::int, hashtext(${matchId}))`,
  );
}
