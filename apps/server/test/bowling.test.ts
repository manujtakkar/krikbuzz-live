import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { get, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyBall,
  createMatchState,
  MATCH_SCRIPTS,
  nextDelivery,
  scriptForRound,
  type BallMessage,
  type Delivery,
} from "@krikbuzz/shared";
import type { DbOrTx } from "../src/db/client";
import { shareMatch, takeMatch } from "../src/db/locks";
import { balls, matches } from "../src/db/schema";
import { LocalLease } from "../src/infra/lease";
import { forgetOldBalls, getBallsAfter, getMatch } from "../src/services/matches";
import { MatchRunner } from "../src/services/runner";
import { range, request, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

const seqs = (balls: BallMessage[]) => balls.map((ball) => ball.seq);

describe("bowlNextBall", () => {
  it("stores a whole round whose fold equals the snapshot, then rolls into the next round", async () => {
    const matchId = await app.newMatch();
    const { db } = app.database;
    let last = await app.bowlBall(matchId);
    while ((await getMatch(db, matchId)).state.status === "live") last = await app.bowlBall(matchId);

    const stored = await getBallsAfter(db, matchId, 0, { limit: 1000 });
    expect(seqs(stored)).toEqual(range(1, last.seq));
    const folded = stored.reduce(applyBall, createMatchState(scriptForRound(1).battingFirstTeamId));
    expect(folded).toEqual((await getMatch(db, matchId)).state);

    const next = await app.bowlBall(matchId);
    expect(next).toMatchObject({ seq: last.seq + 1, round: 2, innings: 1, over: 1, ballInOver: 1 });
  });

  it("keeps seq contiguous when many callers bowl at once", async () => {
    const matchId = await app.newMatch();
    const balls = await Promise.all(range(1, 40).map(() => app.bowlBall(matchId)));
    expect(seqs(balls).sort((a, b) => a - b)).toEqual(range(1, 40));
    const stored = await getBallsAfter(app.database.db, matchId, 0);
    const folded = stored.reduce(applyBall, createMatchState(scriptForRound(1).battingFirstTeamId));
    expect(folded).toEqual((await getMatch(app.database.db, matchId)).state);
  });

  it("does not bowl a second ball inside the minimum gap", async () => {
    const matchId = await app.newMatch();
    const results = await Promise.all(range(1, 5).map(() => app.bowl(matchId, { minGapMs: 60_000 })));
    expect(results.filter((result) => "ball" in result)).toHaveLength(1);
  });

  it("stores the direction of a six, and says nothing about it for other or older balls", async () => {
    const matchId = await app.newMatch();
    const { db } = app.database;
    const six = await app.bowlBall(matchId, { outcome: "6" });
    const four = await app.bowlBall(matchId, { outcome: "4" });
    expect(six.direction).toBeTypeOf("string");
    expect(four).not.toHaveProperty("direction");
    // The commentary is written a moment later, so whole balls cannot be compared here.
    const stored = await getBallsAfter(db, matchId, 0);
    expect(stored.map((ball) => ball.direction)).toEqual([six.direction, undefined]);
    expect(stored[1]).not.toHaveProperty("direction");
    // A six from before directions were stored
    await db
      .update(balls)
      .set({ direction: null })
      .where(and(eq(balls.matchId, matchId), eq(balls.seq, six.seq)));
    expect((await getBallsAfter(db, matchId, 0))[0]).not.toHaveProperty("direction");
  });

  it("bowls the same scripted balls as before a six had a direction", () => {
    const prints = MATCH_SCRIPTS.map(({ seed, battingFirstTeamId }) => {
      const deliveries: Delivery[] = [];
      let state = createMatchState(battingFirstTeamId);
      while (state.status === "live") {
        const { direction: _, ...delivery } = nextDelivery(state, seed);
        deliveries.push(delivery);
        state = applyBall(state, delivery);
      }
      // The teams had other ids then.
      const asBefore = JSON.stringify(deliveries).replaceAll('"aus-', '"lcl-').replaceAll('"ind-', '"hbh-');
      return createHash("sha256").update(asBefore).digest("hex").slice(0, 16);
    });
    expect(prints).toEqual(["224cb62c35b92ed0", "c05c62db256d4701", "6d436b0e97cb0b0a", "a55d3d104dd57246"]);
  });

  it("applies a forced outcome", async () => {
    const matchId = await app.newMatch();
    expect(await app.bowlBall(matchId, { outcome: "6" })).toMatchObject({ runs: 6, boundary: 6, label: "6" });
    expect(await app.bowlBall(matchId, { outcome: "wicket" })).toMatchObject({ score: { wickets: 1 } });
  });
});

it("does not wait for the disk of Postgres while it holds a match, and does everywhere else", async () => {
  const { db } = app.database;
  const waits = async (tx: DbOrTx) => {
    const answer = await tx.execute(sql`SELECT current_setting('synchronous_commit') AS value`);
    return (answer as { rows: { value: string }[] }).rows[0]!.value;
  };
  const usual = await waits(db);
  for (const lock of [takeMatch, shareMatch]) {
    expect(
      await db.transaction(async (tx) => {
        await lock(tx, "demo");
        return waits(tx);
      }),
    ).toBe("off");
  }
  expect(await waits(db)).toBe(usual);
});

describe("old balls", () => {
  it("go when asked, and only those of this match", async () => {
    const { db } = app.database;
    const [matchId, other] = await Promise.all([app.newMatch(), app.newMatch()]);
    await Promise.all([app.bowlMany(matchId, 10), app.bowlMany(other, 3)]);
    await forgetOldBalls(db, matchId, 4);
    expect(seqs(await getBallsAfter(db, matchId, 0))).toEqual(range(5, 10));
    await forgetOldBalls(db, matchId, -100);
    expect(seqs(await getBallsAfter(db, matchId, 0))).toEqual(range(5, 10));
    expect(seqs(await getBallsAfter(db, other, 0))).toEqual(range(1, 3));
  });

  it("go in small steps, oldest first", async () => {
    const { db } = app.database;
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 10);
    await forgetOldBalls(db, matchId, 7, 3);
    expect(seqs(await getBallsAfter(db, matchId, 0))).toEqual(range(4, 10));
    await forgetOldBalls(db, matchId, 7, 3);
    expect(seqs(await getBallsAfter(db, matchId, 0))).toEqual(range(7, 10));
    await forgetOldBalls(db, matchId, 7, 3);
    expect(seqs(await getBallsAfter(db, matchId, 0))).toEqual(range(8, 10));
  });

  it("are deleted at the end of an innings, and a fan from long ago gets all that is left", async () => {
    // 0.05 days with a ball every 2.5 seconds are 1,728 balls.
    const server = await startTestApp({ env: { KEEP_DAYS: "0.05" } });
    const { db } = server.database;
    const matchId = await server.newMatch();
    await server.bowlMany(matchId, 5);
    // As if the match had been going on for much longer.
    await db.update(matches).set({ lastSeq: 3000 }).where(eq(matches.id, matchId));
    const first = await server.bowlBall(matchId);
    expect(first.seq).toBe(3001);
    while ((await getMatch(db, matchId)).state.currentInnings === 1) await server.bowlBall(matchId);
    await waitFor(async () => (await getBallsAfter(db, matchId, 0))[0]?.seq === 3001);

    const fan = await TestSocket.open(server, matchId, 2);
    const { seq } = await server.bowlBall(matchId);
    await fan.waitForSeq(seq);
    expect(fan.seqs).toEqual(range(3001, seq));
    fan.close();
    await server.close();
  });
});

describe("runner", () => {
  it("keeps bowling after errors", async () => {
    let calls = 0;
    const times: number[] = [];
    const runner = new MatchRunner(
      "demo",
      async () => {
        calls += 1;
        if (calls === 2) throw new Error("database blip");
        times.push(Date.now());
        return { ball: { ts: Date.now() } };
      },
      new LocalLease(),
      50,
      { info() {}, warn() {}, error() {} },
    );
    runner.start();
    await waitFor(() => times.length >= 4);
    await runner.stop();
    const stoppedAt = calls;
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(calls).toBe(stoppedAt);
  });

  it("keeps the pace when the lease check hangs, as with a stalled Redis", async () => {
    const times: number[] = [];
    const runner = new MatchRunner(
      "demo",
      async () => {
        times.push(Date.now());
        return { ball: { ts: Date.now() } };
      },
      { hold: () => new Promise(() => {}), release: async () => {} },
      400,
      { info() {}, warn() {}, error() {} },
    );
    runner.start();
    await waitFor(() => times.length >= 4);
    await runner.stop();
    const gaps = times.slice(1).map((time, index) => time - times[index]!);
    // At most one interval plus one limited lease check, with some slack for a busy machine.
    expect(Math.max(...gaps)).toBeLessThan(900);
  });

  it("stands in for a leader that died, before its lease has run out", async () => {
    let lastBallAt = Date.now();
    const gaps: number[] = [];
    // The same rule as in bowlNextBall, which every instance has to follow.
    const bowl = async (minGapMs: number) => {
      const gap = Date.now() - lastBallAt;
      if (gap < minGapMs) return { waitMs: minGapMs - gap };
      gaps.push(gap);
      lastBallAt = Date.now();
      return { ball: { ts: lastBallAt } };
    };
    const silent = { info() {}, warn() {}, error() {} };
    const never = { hold: async () => false, release: async () => {} };
    const leader = new MatchRunner("demo", bowl, new LocalLease(), 200, silent);
    const standIn = new MatchRunner("demo", bowl, never, 200, silent);
    leader.start();
    standIn.start();
    await waitFor(() => gaps.length >= 5);
    // While the leader is there, the other one never bowls.
    expect(Math.max(...gaps)).toBeLessThan(500);
    await leader.stop();
    const before = gaps.length;
    await waitFor(() => gaps.length >= before + 2);
    await standIn.stop();
    const late = gaps.slice(before);
    expect(Math.min(...late)).toBeGreaterThanOrEqual(500);
    expect(Math.max(...late)).toBeLessThan(900);
  });

  it("resumes from the database after a restart, without resetting seq", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "krikbuzz-"));
    try {
      const options = {
        autoBowl: true,
        env: { DATA_DIR: dataDir, DATABASE_URL: undefined, BALL_INTERVAL_MS: "200" },
      };
      const lastSeq = async (server: TestApp) => (await getMatch(server.database.db, "demo")).lastSeq;
      const first = await startTestApp(options);
      await waitFor(async () => (await lastSeq(first)) >= 3);
      const before = await lastSeq(first);
      await first.close();

      const second = await startTestApp(options);
      await waitFor(async () => (await lastSeq(second)) >= before + 2);
      const balls = await getBallsAfter(second.database.db, "demo", 0);
      expect(seqs(balls)).toEqual(range(1, balls.length));
      await second.close();
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe("REST", () => {
  it("lists matches with the live score", async () => {
    const { status, body } = await request(app, "GET", "/api/matches");
    expect(status).toBe(200);
    expect(body.matches.find((match: { id: string }) => match.id === "demo")).toMatchObject({
      status: "live",
      score: [{ innings: 1 }],
    });
  });

  it("returns every ball after since, across page boundaries", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 520);
    const all = await request(app, "GET", `/api/matches/${matchId}/balls?since=1`);
    expect(seqs(all.body.balls)).toEqual(range(2, 520));
    const some = await request(app, "GET", `/api/matches/${matchId}/balls?since=515`);
    expect(seqs(some.body.balls)).toEqual(range(516, 520));
    expect(some.body.balls[0]).toMatchObject({
      type: "ball",
      over: expect.any(Number),
      ts: expect.any(Number),
    });
    const none = await request(app, "GET", `/api/matches/${matchId}/balls?since=99999`);
    expect(none.body).toEqual({ balls: [] });
    const last = await request(app, "GET", `/api/matches/${matchId}/balls?last=30`);
    expect(seqs(last.body.balls)).toEqual(range(491, 520));
  });

  it("returns every ball of every match for since=0, or one match, or one innings", async () => {
    const matchId = await app.newMatch();
    const path = `/api/matches/${matchId}/balls`;
    const bowled = [await app.bowlBall(matchId)];
    while (bowled.at(-1)!.round < 3) bowled.push(await app.bowlBall(matchId));

    for (const query of ["", "?since=0"]) {
      const { body } = await request(app, "GET", path + query);
      expect(seqs(body.balls)).toEqual(range(1, bowled.length));
    }
    const first = await request(app, "GET", `${path}?round=1`);
    expect(seqs(first.body.balls)).toEqual(seqs(bowled.filter((ball) => ball.round === 1)));
    const chase = await request(app, "GET", `${path}?round=1&innings=2`);
    expect(seqs(chase.body.balls)).toEqual(
      seqs(bowled.filter((ball) => ball.round === 1 && ball.innings === 2)),
    );
  });

  it("compresses history only for clients that accept it", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 60);
    const size = async (encoding: string) => {
      const url = new URL(`${app.url}/api/matches/${matchId}/balls?since=0`);
      const response = await new Promise<IncomingMessage>((resolve) =>
        get(url, { headers: { "accept-encoding": encoding } }, resolve),
      );
      let bytes = 0;
      for await (const chunk of response) bytes += (chunk as Buffer).length;
      return { encoding: response.headers["content-encoding"], bytes };
    };
    const [plain, zipped] = [await size("identity"), await size("gzip, br")];
    expect(plain.encoding).toBeUndefined();
    expect(zipped.encoding).toBe("gzip");
    expect(zipped.bytes * 8).toBeLessThan(plain.bytes);
  });

  it("rejects bad input and unknown matches", async () => {
    for (const since of ["abc", "-1", "1.5", "99999999999"]) {
      const { status, body } = await request(app, "GET", `/api/matches/demo/balls?since=${since}`);
      expect(status).toBe(400);
      expect(body.error).toEqual({ code: expect.any(String), message: expect.any(String) });
    }
    for (const path of ["/api/matches/nope", "/api/matches/nope/balls"]) {
      const { status, body } = await request(app, "GET", path);
      expect(status).toBe(404);
      expect(body.error.code).toBe("match_not_found");
    }
  });
});
