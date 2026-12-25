import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyBall, type BallMessage, type MatchState, type Season } from "@krikbuzz/shared";
import { sourceOf } from "../src/services/ballSources";
import { countTable } from "../src/services/season";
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
        { teamId: "aus", runs: 120, wickets: 10, legalBalls: 90 },
        { teamId: "ind", runs: 121, wickets: 3, legalBalls: 60 },
      ],
      [
        { teamId: "ind", runs: 100, wickets: 5, legalBalls: 120 },
        { teamId: "aus", runs: 100, wickets: 5, legalBalls: 120 },
      ],
    ]);
    expect(first).toMatchObject({ teamId: "ind", won: 1, tied: 1, points: 3, form: ["W", "T"] });
    // 221 runs in 30 overs, against 220 in 40.
    expect(first!.netRunRate).toBeCloseTo(221 / 30 - 220 / 40, 2);
    expect(second).toMatchObject({ teamId: "aus", lost: 1, points: 1, form: ["L", "T"] });
  });
});
