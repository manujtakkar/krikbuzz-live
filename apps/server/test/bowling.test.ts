import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyBall, createMatchState, scriptForRound, type BallMessage } from "@krikbuzz/shared";
import { LocalLease } from "../src/infra/lease";
import { getBallsAfter, getMatch } from "../src/services/matches";
import { MatchRunner } from "../src/services/runner";
import { range, request, startTestApp, waitFor, type TestApp } from "./helpers";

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

  it("applies a forced outcome", async () => {
    const matchId = await app.newMatch();
    expect(await app.bowlBall(matchId, { outcome: "6" })).toMatchObject({ runs: 6, boundary: 6, label: "6" });
    expect(await app.bowlBall(matchId, { outcome: "wicket" })).toMatchObject({ score: { wickets: 1 } });
  });
});

describe("runner", () => {
  it("keeps bowling after errors", async () => {
    let calls = 0;
    const times: number[] = [];
    const runner = new MatchRunner(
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
    const all = await request(app, "GET", `/api/matches/${matchId}/balls?since=0`);
    expect(seqs(all.body.balls)).toEqual(range(1, 520));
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
