import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bucketForRuns,
  currentInnings,
  scorePrediction,
  type Bucket,
  type ForcedOutcome,
} from "@krikbuzz/shared";
import { shareMatch } from "../src/db/locks";
import { predictions } from "../src/db/schema";
import { getMatch } from "../src/services/matches";
import { newFan, range, request, sleep, startTestApp, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

const predict = (matchId: string, token: string, over: number, bucket: string = "6-10", innings = 1) =>
  request(app, "POST", `/api/matches/${matchId}/predictions`, { token, body: { innings, over, bucket } });
const mine = async (matchId: string, token: string) =>
  (await request(app, "GET", `/api/matches/${matchId}/predictions/me`, { token })).body.predictions;
const leaderboard = async (matchId: string) =>
  (await request(app, "GET", `/api/matches/${matchId}/leaderboard`)).body.leaderboard;

async function bowlOver(matchId: string, outcomes: ForcedOutcome[]): Promise<void> {
  for (const outcome of outcomes) await app.bowlBall(matchId, { outcome });
}
async function playUntil(matchId: string, isDone: (state: Awaited<ReturnType<typeof getMatch>>) => boolean) {
  while (!isDone(await getMatch(app.database.db, matchId))) await app.bowlBall(matchId);
}

describe("making a prediction", () => {
  it("returns 201, once per over", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    const first = await predict(matchId, token, 1);
    expect(first.status).toBe(201);
    expect(first.body.prediction).toMatchObject({
      round: 1,
      innings: 1,
      over: 1,
      bucket: "6-10",
      status: "pending",
    });
    const again = await predict(matchId, token, 1, "11+");
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("already_predicted");
    expect((await predict(matchId, token, 2)).status).toBe(201);
  });

  it("accepts the next innings of this round", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    expect((await predict(matchId, token, 1, "0-5", 2)).status).toBe(201);
  });

  it("lets exactly one of many identical requests through", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    const responses = await Promise.all(range(1, 20).map(() => predict(matchId, token, 3)));
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(19);
    expect(await mine(matchId, token)).toHaveLength(1);
  });

  it("rejects bad input, no token and unknown matches", async () => {
    const { token } = await newFan(app);
    const path = "/api/matches/demo/predictions";
    const good = { innings: 1, over: 5, bucket: "0-5" };
    for (const bad of [
      { innings: 3 },
      { over: 0 },
      { over: 21 },
      { over: 1.5 },
      { bucket: "7-9" },
      { over: "2" },
    ]) {
      expect((await request(app, "POST", path, { token, body: { ...good, ...bad } })).status).toBe(400);
    }
    expect((await request(app, "POST", path, { body: good })).status).toBe(401);
    expect((await predict("nope", token, 1)).status).toBe(404);
    expect((await request(app, "GET", "/api/matches/nope/leaderboard")).status).toBe(404);
  });
});

describe("locking", () => {
  it("locks on the first ball, even when it is a wide", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    await app.bowlBall(matchId, { outcome: "wide" });
    const late = await predict(matchId, token, 1);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("over_locked");
    expect((await predict(matchId, token, 2)).status).toBe(201);
  });

  it("locks a finished innings, including overs that were never bowled", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    await bowlOver(matchId, Array<ForcedOutcome>(10).fill("bowled"));
    expect((await predict(matchId, token, 15, "0-5", 1)).status).toBe(409);
    expect((await predict(matchId, token, 1, "0-5", 2)).status).toBe(201);
  });

  it("never accepts a prediction that lands after the first ball", async () => {
    const fans = await Promise.all(range(1, 12).map(() => newFan(app)));
    for (let attempt = 0; attempt < 8; attempt++) {
      const matchId = await app.newMatch();
      const { db } = app.database;
      const countRows = async () =>
        (await db.select().from(predictions).where(eq(predictions.matchId, matchId))).length;
      const half = fans.length / 2;
      const [early, rowsWhenBallCommitted, late] = await Promise.all([
        Promise.all(fans.slice(0, half).map(({ token }) => predict(matchId, token, 1))),
        app.bowlBall(matchId, { outcome: "1" }).then(countRows),
        Promise.all(fans.slice(half).map(({ token }) => predict(matchId, token, 1))),
      ]);
      const accepted = [...early, ...late].filter(({ status }) => status === 201).length;
      const rows = await countRows();
      expect(rows).toBe(accepted);
      // If any prediction had landed after the ball, there would now be more rows than there were then.
      expect(rows).toBe(rowsWhenBallCommitted);
      expect((await predict(matchId, fans[0]!.token, 1)).status).toBe(409);
    }
  });
});

// PGlite has one connection, so only real Postgres can show transactions waiting for each other.
describe.skipIf(!process.env.TEST_DATABASE_URL)("a crowd of predictions", () => {
  it("lets a waiting ball go before predictions that came later", async () => {
    const matchId = await app.newMatch();
    const late = await newFan(app);
    let finish = () => {};
    const slowPrediction = app.database.db.transaction(async (tx) => {
      await shareMatch(tx, matchId);
      await new Promise<void>((resolve) => (finish = resolve));
    });
    await sleep(100);
    const ball = app.bowlBall(matchId);
    await sleep(100);
    const answer = predict(matchId, late.token, 1);
    await sleep(100);
    finish();
    await Promise.all([slowPrediction, ball]);
    // With row locks the late prediction would have slipped in first, and been accepted.
    expect((await answer).body.error.code).toBe("over_locked");
  });

  it("never makes the ball wait for a database connection", async () => {
    const matchId = await app.newMatch();
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    // More open transactions than the shared pool has connections.
    const crowd = Array.from({ length: 20 }, () => app.database.db.transaction(() => held));
    await sleep(100);
    const winner = await Promise.race([app.bowlBall(matchId), sleep(2_000).then(() => "too late")]);
    finish();
    await Promise.all(crowd);
    expect(winner).toMatchObject({ seq: 1 });
  });
});

describe("scoring", () => {
  it.each<[string, ForcedOutcome[], number]>([
    ["5 runs", ["1", "4", "0", "0", "0", "0"], 5],
    ["6 runs with a wide", ["wide", "4", "0", "0", "0", "0", "0"], -1],
    ["12 runs", ["6", "6", "0", "0", "0", "0"], 12],
    ["byes count", ["bye", "0", "0", "0", "0", "0"], -1],
  ])("settles all three buckets for %s", async (_name, outcomes, expectedRuns) => {
    const matchId = await app.newMatch();
    const buckets: Bucket[] = ["0-5", "6-10", "11+"];
    const fans = await Promise.all(buckets.map(() => newFan(app)));
    await Promise.all(fans.map(({ token }, index) => predict(matchId, token, 1, buckets[index])));
    await bowlOver(matchId, outcomes);
    const { state } = await getMatch(app.database.db, matchId);
    const { runs } = currentInnings(state).overs[0]!;
    if (expectedRuns >= 0) expect(runs).toBe(expectedRuns);
    for (const [index, { token }] of fans.entries()) {
      expect((await mine(matchId, token))[0]).toMatchObject({
        status: "settled",
        actualRuns: runs,
        points: scorePrediction(buckets[index]!, runs),
      });
    }
  });

  it("settles on the runs scored when the innings ends mid-over, and voids overs never bowled", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    await predict(matchId, token, 2, "0-5");
    await predict(matchId, token, 3, "0-5");
    await predict(matchId, token, 1, "0-5", 2);
    await bowlOver(matchId, Array<ForcedOutcome>(10).fill("bowled"));
    const byOver = Object.fromEntries(
      (await mine(matchId, token)).map((p: { innings: number; over: number }) => [
        `${p.innings}.${p.over}`,
        p,
      ]),
    );
    expect(byOver["1.2"]).toMatchObject({ status: "settled", points: 10, actualRuns: 0 });
    expect(byOver["1.3"]).toMatchObject({ status: "void", points: null });
    expect(byOver["2.1"]).toMatchObject({ status: "pending" });
  });

  it("allows the same over again in the next round", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    expect((await predict(matchId, token, 5)).status).toBe(201);
    await playUntil(matchId, (match) => match.round === 2);
    const again = await predict(matchId, token, 5);
    expect(again.status).toBe(201);
    expect(again.body.prediction.round).toBe(2);
    await playUntil(matchId, (match) => currentInnings(match.state).overs.length > 5);
    const settled = await mine(matchId, token);
    expect(settled.map((p: { status: string }) => p.status)).toEqual(["settled", "settled"]);
  });
});

describe("leaderboard", () => {
  it("ranks by points, then correct predictions, then who got there first", async () => {
    const matchId = await app.newMatch();
    const [exact, adjacent, wrong, early] = await Promise.all(
      ["Exact", "Adjacent", "Wrong", "Early"].map((name) => newFan(app, name)),
    );
    // Over 1 goes for 0, over 2 for 12.
    await predict(matchId, early!.token, 1, "0-5");
    await predict(matchId, adjacent!.token, 1, "6-10");
    await predict(matchId, wrong!.token, 1, "11+");
    await predict(matchId, exact!.token, 2, "11+");
    await bowlOver(matchId, Array<ForcedOutcome>(6).fill("0"));
    await bowlOver(matchId, ["6", "6", "0", "0", "0", "0"]);
    expect(await leaderboard(matchId)).toEqual([
      { rank: 1, userId: early!.id, name: "Early", points: 10, correct: 1 },
      { rank: 2, userId: exact!.id, name: "Exact", points: 10, correct: 1 },
      { rank: 3, userId: adjacent!.id, name: "Adjacent", points: 3, correct: 0 },
      { rank: 4, userId: wrong!.id, name: "Wrong", points: 0, correct: 0 },
    ]);
  });

  it("broadcasts the result and the leaderboard when an over is settled", async () => {
    const matchId = await app.newMatch();
    const { token } = await newFan(app);
    await predict(matchId, token, 1, "0-5");
    const socket = await TestSocket.open(app, matchId);
    await bowlOver(matchId, ["1", "1", "1", "1", "0", "0"]);
    await expect.poll(() => socket.ofType("leaderboard").length).toBe(1);
    expect(socket.ofType("prediction_result")).toEqual([
      {
        type: "prediction_result",
        matchId,
        round: 1,
        innings: 1,
        over: 1,
        runs: 4,
        bucket: bucketForRuns(4),
      },
    ]);
    expect(socket.ofType("leaderboard")[0]!.leaderboard).toMatchObject([{ rank: 1, points: 10, correct: 1 }]);
    // The ball that settled the over arrives before its result.
    const types = socket.messages.map((message) => message.type);
    expect(types.indexOf("prediction_result")).toBeGreaterThan(types.lastIndexOf("ball"));
    socket.close();
  });
});
