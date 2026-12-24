import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cricketAnswers } from "../src/db/schema";
import { CricketApi } from "../src/services/cricketApi";
import { WorldService } from "../src/services/world";
import { request, startTestApp, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());
beforeEach(async () => void (await app.database.db.delete(cricketAnswers)));

const DAY = 24 * 60 * 60_000;
/** Noon, so that half of the day is left. */
const NOON = Math.floor(Date.UTC(2026, 11, 24) / DAY) * DAY + DAY / 2;
const live = {
  id: "m1",
  name: "Northland vs Southland, 3rd T20I, Southland tour of Northland, 2026",
  matchType: "t20",
  status: "Southland need 12 runs in 9 balls",
  venue: "Old Park",
  dateTimeGMT: "2026-12-24T09:30:00",
  teams: ["Southland", "Northland"],
  teamInfo: [{ name: "Northland", shortname: "NOR" }],
  score: [
    { r: 171, w: 6, o: 20, inning: "Northland Inning 1" },
    { r: 160, w: 4, o: 18.3, inning: "southland Inning 1" },
  ],
  series_id: "s1",
  matchStarted: true,
  matchEnded: false,
};
const fixture = {
  ...{ id: "f1", dateTimeGMT: "2026-12-25T04:30:00", matchType: "odi", status: "Match not started" },
  ...{ ms: "fixture", t1: "India [IND]", t2: "Sri Lanka [SL]", t1s: "", t2s: "", series: "Tour of India" },
};
const card = {
  ...live,
  tossWinner: "northland",
  tossChoice: "bat",
  scorecard: [
    {
      inning: "Northland Inning 1",
      extras: { r: 7, b: 1 },
      batting: [
        {
          batsman: { id: "x", name: "A Stone" },
          "dismissal-text": "c Reed b Hall",
          r: 64,
          b: 41,
          "4s": 5,
          "6s": 3,
        },
        { batsman: { id: "y", name: "B Wood" }, "dismissal-text": "", r: "12", b: 9, "4s": 1, "6s": 0 },
      ],
      bowling: [{ bowler: { id: "z", name: "C Hall" }, o: 4, m: 0, r: 31, w: 2 }],
    },
  ],
};

type Answers = Record<string, unknown>;
/** A provider that gives these answers by the name of the question, and counts what it was asked. */
function provider(answers: Answers, info: object = {}) {
  const asked: string[] = [];
  const load = vi.fn(async (url: string) => {
    const { pathname } = new URL(url);
    const path = pathname.split("/").at(-1)!;
    asked.push(path);
    if (answers[path] instanceof Error) throw answers[path];
    return Response.json(
      path in answers
        ? { status: "success", data: answers[path], info }
        : { status: "failure", reason: "not part of your plan", info },
    );
  });
  return { asked, load: load as unknown as typeof fetch };
}
const log = { warn: vi.fn() };
function start(answers: Answers, options: { info?: object; limit?: number; key?: string } = {}) {
  const { asked, load } = provider(answers, options.info);
  const key = "key" in options ? options.key : "secret-key";
  const api = new CricketApi(key, app.database.db, log, options.limit ?? 100, load);
  return { asked, api, world: new WorldService(api) };
}
const LISTS = { currentMatches: [live], cricScore: [[], fixture] };

describe("scores of real matches", () => {
  it("are switched off without a key", async () => {
    const { asked, world } = start(LISTS, { key: undefined });
    expect(await world.get(NOON)).toEqual({ isConnected: false, updatedAt: null, matches: [] });
    expect(asked).toEqual([]);
    expect((await request(app, "GET", "/api/world")).body.isConnected).toBe(false);
  });

  it("join both lists, skip damaged entries, and put the side that batted first on top", async () => {
    const { world } = start(LISTS);
    const { matches } = await world.get(NOON);
    expect(matches.map(({ id, stage }) => [id, stage])).toEqual([
      ["m1", "live"],
      ["f1", "upcoming"],
    ]);
    expect(matches[0]).toEqual({
      ...{ id: "m1", league: "Southland tour of Northland, 2026", title: "Northland vs Southland, 3rd T20I" },
      ...{ status: live.status, venue: "Old Park", stage: "live", format: "T20", seriesId: "s1" },
      ...{ startsAt: Date.UTC(2026, 11, 24, 9, 30), isInternational: false, isWomen: false },
      teams: [
        { name: "Northland", code: "NOR", score: "171/6 (20)" },
        { name: "Southland", code: "SOU", score: "160/4 (18.3)" },
      ],
    });
    expect(matches[1]).toMatchObject({
      ...{ league: "Tour of India", isInternational: true, format: "ODI" },
      teams: [{ name: "India", code: "IND", score: null }, { code: "SL" }],
    });
  });

  it("in the short list have the right order and format, whatever the provider says", async () => {
    const result = (t1s: string, t2s: string, status: string) => ({
      ...fixture,
      ...{ ms: "result", dateTimeGMT: "2026-12-23T04:30:00", matchType: "t20", t1s, t2s, status },
    });
    const first = async (entry: object) => {
      await app.database.db.delete(cricketAnswers);
      const [match] = (await start({ currentMatches: [], cricScore: [entry] }).world.get(NOON)).matches;
      return [match!.teams[0]!.name, match!.format];
    };
    expect(await first(result("169/5 (16.3)", "168/8 (20)", "India won by 5 wkts"))).toEqual([
      "Sri Lanka",
      "T20",
    ]);
    expect(await first(result("69/10 (22.3)", "279/6 (50)", "Sri Lanka won by 210 runs"))).toEqual([
      "Sri Lanka",
      "One-day",
    ]);
    expect(await first(result("171/6 (20)", "160/9 (20)", "India won by 11 runs"))).toEqual(["India", "T20"]);
  });

  it("give the second innings to the other side when the provider names one side twice", async () => {
    const score = live.score.map((each) => ({ ...each, inning: "Northland Inning 1" }));
    const { world } = start({ ...LISTS, currentMatches: [{ ...live, score }] });
    const [first] = (await world.get(NOON)).matches;
    expect(first!.teams.map((team) => team.score)).toEqual(["171/6 (20)", "160/4 (18.3)"]);
  });

  it("are asked for once, however many fans look, and a restart does not ask again", async () => {
    const { asked, world } = start(LISTS);
    await Promise.all(Array.from({ length: 50 }, () => world.get(NOON)));
    expect(asked.sort()).toEqual(["cricScore", "currentMatches"]);
    const again = start(LISTS);
    expect((await again.world.get(NOON + 60_000)).matches).toHaveLength(2);
    expect(again.asked).toEqual([]);
  });

  it("never go over the limit of the day, and start again on the next day", async () => {
    const { asked, world } = start(LISTS, { limit: 30 });
    for (let now = NOON - DAY / 2; now < NOON + DAY / 2; now += 60_000) await world.get(now);
    expect(asked.length).toBeGreaterThan(20);
    expect(asked.length).toBeLessThanOrEqual(30);
    const before = asked.length;
    await world.get(NOON + DAY / 2 + 60_000);
    expect(asked.length).toBeGreaterThan(before);
  });

  it("believe the provider when it has counted more requests than we did", async () => {
    const { asked, world } = start(LISTS, { info: { hitsToday: 99, hitsLimit: 100 } });
    await world.get(NOON);
    const { length } = asked;
    await world.get(NOON + 5 * 60 * 60_000);
    expect(asked).toHaveLength(length);
  });

  it("keep the last answer when the provider fails, and never log the key", async () => {
    const answers: Answers = { ...LISTS };
    const { world } = start(answers);
    await world.get(NOON);
    answers.currentMatches = new Error("failed: apikey=secret-key");
    expect((await world.get(NOON + 2 * 60 * 60_000)).matches[0]!.id).toBe("m1");
    expect(log.warn).toHaveBeenCalled();
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain("secret-key");
  });
});

describe("the page of a real match", () => {
  it("has the scorecard, and a value that is text is still a number", async () => {
    const { world } = start({ ...LISTS, match_scorecard: card });
    const page = (await world.match("m1", NOON))!;
    expect(page).toMatchObject({ missing: null, toss: "Northland won the toss and chose to bat" });
    expect(page.innings).toHaveLength(1);
    expect(page.innings[0]).toMatchObject({ title: "Northland", score: "171/6 (20)", extras: 7 });
    expect(page.innings[0]!.batting).toMatchObject([
      { name: "A Stone", how: "c Reed b Hall", runs: 64, balls: 41, fours: 5, sixes: 3 },
      { name: "B Wood", how: "not out", runs: 12 },
    ]);
    expect(page.innings[0]!.bowling).toMatchObject([{ name: "C Hall", overs: "4", runs: 31, wickets: 2 }]);
  });

  it("says why there is no scorecard, and spends nothing on a fixture or an invented address", async () => {
    const { asked, world } = start(LISTS);
    expect((await world.match("m1", NOON))!.missing).toBe("not-offered");
    await world.match("m1", NOON + 60 * 60_000);
    expect(asked.filter((path) => path === "match_scorecard")).toHaveLength(1);
    expect((await world.match("f1", NOON))!.missing).toBe("not-started");
    expect(await world.match("invented", NOON)).toBeNull();
    expect(asked.filter((path) => path === "match_scorecard")).toHaveLength(1);
  });

  it("does not ask again once the match is over", async () => {
    const over = { ...card, matchEnded: true, status: "Northland won by 3 runs" };
    const { asked, world } = start({ ...LISTS, match_scorecard: over });
    for (const hours of [0, 6, 30]) await world.match("m1", NOON + hours * 60 * 60_000);
    expect(asked.filter((path) => path === "match_scorecard")).toHaveLength(1);
    expect((await world.match("m1", NOON))!.match).toMatchObject({ stage: "finished", status: over.status });
  });
});

describe("the page of a series", () => {
  const row = { matches: 3, ties: 0, nr: 0 };
  const answers = {
    ...LISTS,
    series_info: { info: { name: "Southland tour" }, matchList: [{ ...live, id: "m0" }, live] },
    series_points: [
      { ...row, teamname: "Southland", wins: 1, loss: 2 },
      { ...row, teamname: "Northland", wins: 2, loss: 1 },
    ],
  };
  it("has the matches and the table, the best side first", async () => {
    const { world } = start(answers);
    const page = (await world.series("s1", NOON))!;
    expect(page.name).toBe("Southland tour");
    expect(page.matches.map(({ id }) => id)).toEqual(["m0", "m1"]);
    expect(page.table.map(({ team, won }) => [team, won])).toEqual([
      ["Northland", 2],
      ["Southland", 1],
    ]);
    expect(await world.match("m0", NOON)).not.toBeNull();
    expect(await world.series("invented", NOON)).toBeNull();
  });
  it("works without a table", async () => {
    const { world } = start({ ...answers, series_points: null });
    expect((await world.series("s1", NOON))!.table).toEqual([]);
  });
});
