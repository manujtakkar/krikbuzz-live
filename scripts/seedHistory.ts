/**
 * Fills the demo match with days of balls, to test the server with a long history.
 *
 *   DATABASE_URL=... npm run seed:history -- --balls 250000
 *
 * Without DATABASE_URL it fills the PGlite folder in DATA_DIR. The match must be empty and the server
 * stopped. The balls are the ones that the match would really have had, one every 2.5 seconds until now.
 */
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { applyBall, DEMO_MATCH, type MatchState } from "@krikbuzz/shared";
import { ballFacts } from "../apps/server/src/ai/ballFacts";
import { ENGLISH } from "../apps/server/src/ai/english";
import { HINDI } from "../apps/server/src/ai/hindi";
import { openDatabase } from "../apps/server/src/db/client";
import { balls, matches } from "../apps/server/src/db/schema";
import { loadEnv } from "../apps/server/src/env";
import { sourceOf } from "../apps/server/src/services/ballSources";
import { toBallRow } from "../apps/server/src/services/bowling";
import { ensureMatch, getMatch, toBallMessage, type BallRow } from "../apps/server/src/services/matches";

const BATCH = 1_000;

const { values } = parseArgs({ options: { balls: { type: "string", default: "250000" } } });
const count = Number(values.balls);
const env = loadEnv();
const { id, title } = DEMO_MATCH;
const { db, close } = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
await ensureMatch(db, id, title);
if ((await getMatch(db, id)).lastSeq > 0) throw new Error("The demo match already has balls.");

const source = sourceOf(id);
const firstBallAt = Date.now() - count * env.BALL_INTERVAL_MS;
let round = 1;
let state: MatchState = source.firstState(round);
let batch: BallRow[] = [];
for (let seq = 1; seq <= count; seq++) {
  if (state.status === "complete") state = source.firstState(++round);
  const delivery = source.nextBall(state, round);
  state = applyBall(state, delivery);
  const where = { matchId: id, seq, round, ts: firstBallAt + seq * env.BALL_INTERVAL_MS };
  const row = toBallRow(where, delivery, state.innings[delivery.innings - 1]!);
  const facts = ballFacts(toBallMessage(row));
  row.commentary = ENGLISH.template(facts, seq);
  row.commentaryHi = HINDI.template(facts, seq);
  row.commentarySource = row.commentaryHiSource = "template";
  batch.push(row);
  if (batch.length < BATCH && seq < count) continue;
  await db.insert(balls).values(batch);
  batch = [];
}
await db
  .update(matches)
  .set({ round, state, lastSeq: count, lastBallAt: Date.now() })
  .where(eq(matches.id, id));
console.log(`Stored ${count} balls of ${round} rounds.`);
await close();
