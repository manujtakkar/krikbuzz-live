import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { applyBall, type BallMessage, type MatchState, type Season } from "@krikbuzz/shared";
import { sourceOf } from "../src/services/ballSources";
import { countTable } from "../src/services/season";
import { REFRESH_MS, WorldService } from "../src/services/world";
import { request, startTestApp, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

/** Bowls until two matches are over and a third has begun. */
async function bowlTwoMatches(matchId: string): Promise<BallMessage[]> {
  const bowled: BallMessage[] = [];
  do bowled.push(await app.bowlBall(matchId));
  while (bowled.at(-1)!.round < 3);
  return bowled;
}

describe("season statistics", () => {
  it("are empty before the first match is over, and 404 for an unknown match", async () => {
    const id = await app.newMatch();
    await app.bowlMany(id, 3);
    const { status, body } = await request(app, "GET", `/api/matches/${id}/season`);
    expect(status).toBe(200);
    expect(body).toEqual({ matches: 0, players: [], table: [] });
    expect((await request(app, "GET", "/api/matches/none/season")).status).toBe(404);
  });

  it("are the same as the sum of the scorecards", async () => {
    const id = await app.newMatch();
    const bowled = await bowlTwoMatches(id);
    const season = (await request(app, "GET", `/api/matches/${id}/season`)).body as Season;
    expect(season.matches).toBe(2);

    const cards = [1, 2].map((round) =>
      bowled
        .filter((ball) => ball.round === round)
        .reduce<MatchState>((state, ball) => applyBall(state, ball), sourceOf(id).firstState(round)),
    );
    const innings = cards.flatMap((card) => card.innings);
    for (const { playerId, batting, bowling } of season.players) {
      const bats = innings.flatMap((each) => each.batters.filter((card) => card.playerId === playerId));
      const sum = (key: "runs" | "balls" | "fours" | "sixes") =>
        bats.reduce((all, card) => all + card[key], 0);
      expect(batting, playerId).toMatchObject({
        runs: sum("runs"),
        balls: sum("balls"),
        fours: sum("fours"),
        sixes: sum("sixes"),
        outs: bats.filter((card) => card.status === "out").length,
        highest: Math.max(0, ...bats.map((card) => card.runs)),
      });
      const spells = innings.flatMap((each) => each.bowlers.filter((card) => card.playerId === playerId));
      const total = (key: "runs" | "wickets" | "legalBalls") =>
        spells.reduce((all, card) => all + card[key], 0);
      expect(bowling, playerId).toMatchObject({
        runs: total("runs"),
        wickets: total("wickets"),
        legalBalls: total("legalBalls"),
      });
    }
    expect(season.table.reduce((all, team) => all + team.points, 0)).toBe(4);
  });

  it("are not offered for a real match that is only played again", async () => {
    const { body } = await request(app, "GET", "/api/matches/ind-sa-2024/season");
    expect(body.matches).toBe(0);
  });

  it("rank teams by points, then by net run rate, and all out counts as all overs", () => {
    const [first, second] = countTable([
      [
        { teamId: "lcl", runs: 120, wickets: 10, legalBalls: 90 },
        { teamId: "hbh", runs: 121, wickets: 3, legalBalls: 60 },
      ],
      [
        { teamId: "hbh", runs: 100, wickets: 5, legalBalls: 120 },
        { teamId: "lcl", runs: 100, wickets: 5, legalBalls: 120 },
      ],
    ]);
    expect(first).toMatchObject({ teamId: "hbh", won: 1, tied: 1, points: 3, form: ["W", "T"] });
    // 221 runs in 30 overs, against 220 in 40.
    expect(first!.netRunRate).toBeCloseTo(221 / 30 - 220 / 40, 2);
    expect(second).toMatchObject({ teamId: "lcl", lost: 1, points: 1, form: ["L", "T"] });
  });
});

describe("scores of real matches", () => {
  const match = {
    id: "m1",
    name: "Northland vs Southland, 3rd T20I, Southland tour of Northland, 2026",
    status: "Southland need 12 runs in 9 balls",
    venue: "Old Park",
    teams: ["Northland", "Southland"],
    teamInfo: [{ name: "Northland", shortname: "NOR" }],
    score: [
      { r: 171, w: 6, o: 20, inning: "Northland Inning 1" },
      { r: 160, w: 4, o: 18.3, inning: "southland Inning 1" },
    ],
    matchStarted: true,
    matchEnded: false,
  };
  const log = { warn: vi.fn() };
  const reply = (body: unknown) => vi.fn(async () => Response.json(body)) as unknown as typeof fetch;

  it("are switched off without a key", async () => {
    const load = reply({});
    const world = new WorldService(undefined, log, load);
    expect(await world.get()).toEqual({ isConnected: false, updatedAt: null, matches: [] });
    expect(load).not.toHaveBeenCalled();
    expect((await request(app, "GET", "/api/world")).body.isConnected).toBe(false);
  });

  it("are asked for once, however many fans look, and again after a while", async () => {
    const load = reply({ status: "success", data: [match] });
    const world = new WorldService("secret-key", log, load);
    const [scores] = await Promise.all(Array.from({ length: 50 }, () => world.get(REFRESH_MS)));
    expect(load).toHaveBeenCalledTimes(1);
    expect(scores!.matches[0]).toEqual({
      id: "m1",
      league: "Southland tour of Northland, 2026",
      title: "Northland vs Southland, 3rd T20I",
      status: match.status,
      venue: "Old Park",
      stage: "live",
      teams: [
        { name: "Northland", code: "NOR", score: "171/6 (20)" },
        { name: "Southland", code: "SOU", score: "160/4 (18.3)" },
      ],
    });
    await world.get(REFRESH_MS * 2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("give the second innings to the other side when the provider names one side twice", async () => {
    const inning = match.score[0]!.inning;
    const score = match.score.map((each) => ({ ...each, inning }));
    const world = new WorldService(
      "secret-key",
      log,
      reply({ status: "success", data: [{ ...match, score }] }),
    );
    const [first] = (await world.get(REFRESH_MS)).matches;
    expect(first!.teams.map((team) => team.score)).toEqual(["171/6 (20)", "160/4 (18.3)"]);
  });

  it("keep the last answer when the provider fails, and never log the key", async () => {
    let isBroken = false;
    const load = vi.fn(async (url: string) => {
      if (isBroken) throw new Error(`failed: ${url}`);
      return Response.json({ status: "success", data: [match] });
    });
    const world = new WorldService("secret-key", log, load as unknown as typeof fetch);
    await world.get(REFRESH_MS);
    isBroken = true;
    await world.get(REFRESH_MS * 2);
    expect((await world.get(REFRESH_MS * 2)).matches).toHaveLength(1);
    expect(log.warn).toHaveBeenCalled();
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("secret-key");
  });
});
