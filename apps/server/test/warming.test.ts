import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { MATCH_SCRIPTS } from "@krikbuzz/shared";
import { olderKey, type BallFacts } from "../src/ai/ballFacts";
import { AiCache } from "../src/ai/cache";
import { GuardLog } from "../src/ai/guardLog";
import type { Db } from "../src/db/client";
import { balls, inningsSummaries } from "../src/db/schema";
import { CommentaryService, scriptedFacts } from "../src/services/commentary";
import {
  findSummaryProblem,
  inningsFacts,
  templateSummary,
  type InningsFacts,
} from "../src/services/inningsSummary";
import { getMatch } from "../src/services/matches";
import { FakeLlm } from "./fakeLlm";
import { request, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

describe("warming", () => {
  /** A model that always writes acceptable lines, in the language it is asked for. */
  const goodModel = () =>
    new FakeLlm((r) => {
      if (r.purpose === "summary") return templateSummary(JSON.parse(r.user) as InningsFacts);
      const input = JSON.parse(r.user) as { i: number; batter: string; bowler: string; playerOut?: string }[];
      const isHindi = r.system.includes("Devanagari");
      return {
        lines: input.map((b) => ({
          i: b.i,
          text: isHindi
            ? `${b.bowler} और ${b.batter} की टक्कर${b.playerOut ? ", और विकेट" : ""}।`
            : JSON.stringify(b).includes('"wicket":null')
              ? `${b.batter} against ${b.bowler}, great contest.`
              : "What a wicket that is!",
        })),
      };
    });
  const silent = { info() {}, warn() {}, error() {} };
  const serviceWith = (db: Db, llm: FakeLlm) =>
    new CommentaryService({
      db,
      llm,
      cache: new AiCache(db),
      guard: new GuardLog(db, silent),
      log: silent,
      publish: async () => {},
    });

  it("covers every scripted ball in both languages, 20 at a time, and all summaries, once", async () => {
    const app = await startTestApp();
    const { db } = app.database;
    const llm = goodModel();
    const perScript = MATCH_SCRIPTS.map((script) => scriptedFacts("en", script).size);
    const total = 2 * perScript.reduce((sum, count) => sum + count, 0);
    expect(total).toBeGreaterThan(1_800);
    expect(await serviceWith(db, llm).warm()).toEqual({ total, stored: total });
    const calls = 2 * perScript.reduce((sum, count) => sum + Math.ceil(count / 20), 0);
    expect(llm.count("commentary")).toBeLessThanOrEqual(calls);
    expect(llm.count("summary")).toBe(8); // Two innings in each of the four scripts.

    // After a restart nothing has to be written again.
    const second = goodModel();
    expect(await serviceWith(db, second).warm({ firstScript: 2 })).toEqual({ total, stored: total });
    expect(second.requests).toHaveLength(0);
    await app.close();
  });

  it("starts with the match that is being played, in both languages", async () => {
    const app = await startTestApp();
    const llm = goodModel();
    const service = serviceWith(app.database.db, llm);
    let isFirst = true;
    await service.warm({ firstScript: 2, onProgress: () => isFirst && ((isFirst = false), service.stop()) });
    const [first] = scriptedFacts("en", MATCH_SCRIPTS[2]!).values();
    expect(llm.requests[0]!.user).toContain(first!.batter);
    expect(llm.requests.every((request) => !request.system.includes("Devanagari"))).toBe(true);
    await app.close();
  });

  it("drops and rewrites a stored line that no longer passes the check", async () => {
    const llm = goodModel();
    const app = await startTestApp({ llm, commentaryGapMs: 0 });
    const { db } = app.database;
    const matchId = await app.newMatch();
    const [[key, facts], [secondKey, secondFacts]] = [...scriptedFacts("en", MATCH_SCRIPTS[0]!)] as [
      [string, BallFacts],
      [string, BallFacts],
    ];
    // The first line was stored under the older key and is fine. The second one invents a streak.
    const cache = new AiCache(db);
    const oldLine = `${facts.bowler} to ${facts.batter}, and what a contest.`;
    await cache.set(olderKey(facts), oldLine);
    await cache.set(secondKey, `Three in a row for ${secondFacts.batter}!`);
    await app.bowlMany(matchId, 2);
    const stored = () => db.select().from(balls).where(eq(balls.matchId, matchId)).orderBy(balls.seq);
    await waitFor(async () => (await stored()).every((row) => row.commentarySource === "ai"));
    const [first, second] = await stored();
    expect(first!.commentary).toBe(oldLine);
    expect(second!.commentary).not.toContain("Three in a row");
    expect(await cache.getMany([key])).toEqual(new Map());
    await app.close();
  });
});

describe("innings summary", () => {
  async function playInnings(app: TestApp, matchId: string) {
    while ((await getMatch(app.database.db, matchId)).state.currentInnings === 1) await app.bowlBall(matchId);
    return (await getMatch(app.database.db, matchId)).state;
  }

  it("uses the model when it stays with the facts, and exactly 3 highlights", async () => {
    let badReplies = 1;
    const llm = new FakeLlm((r) => {
      if (r.purpose !== "summary") return new Error("skip");
      const facts = JSON.parse(r.user) as ReturnType<typeof inningsFacts>;
      const good = templateSummary(facts);
      // The first reply invents a number, so it must be refused and asked again.
      return badReplies-- > 0 ? { ...good, summary: "A record 999 runs were scored in this innings." } : good;
    });
    const app = await startTestApp({ llm, commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    const state = await playInnings(app, matchId);
    await waitFor(() => socket.ofType("innings_summary").length === 1);
    const message = socket.ofType("innings_summary")[0]!;
    expect(message).toMatchObject({ round: 1, innings: 1, source: "ai" });
    expect(message.highlights).toHaveLength(3);
    expect(message.summary).toContain(`${state.innings[0]!.runs}/${state.innings[0]!.wickets}`);
    expect(llm.count("summary")).toBe(2);
    const { body } = await request(app, "GET", `/api/matches/${matchId}/summaries`);
    expect(body.summaries).toEqual([message]);
    socket.close();
    await app.close();
  });

  it("falls back to a template when the model keeps inventing", async () => {
    const llm = new FakeLlm(() => ({
      summary: "Virat Kohli made 200 not out in a famous win.",
      highlights: ["He hit 40 sixes.", "He bowled too.", "What a night."],
    }));
    const app = await startTestApp({ llm, commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    await playInnings(app, matchId);
    const rows = () => app.database.db.select().from(inningsSummaries);
    await waitFor(async () => (await rows()).length === 1);
    const [row] = await rows();
    expect(row!.source).toBe("template");
    expect(row!.highlights).toHaveLength(3);
    expect(JSON.stringify(row)).not.toMatch(/Kohli|200/);
    await app.close();
  });

  it("judges every sentence word by word", () => {
    const facts: InningsFacts = {
      battingTeam: "Harbour Herons",
      bowlingTeam: "Lantern City Lynx",
      runs: 167,
      wickets: 10,
      overs: "19.3",
      runRate: 8.56,
      fours: 15,
      sixes: 5,
      extras: 9,
      topBatter: { name: "Adil Merchanti", runs: 38, balls: 28 },
      topBowler: { name: "Arjav Lokhil", wickets: 4, runs: 30 },
      bestOver: { over: 5, runs: 17 },
      target: 168,
      result: null,
    };
    const problemWith = (summary: string) =>
      findSummaryProblem({ summary, highlights: ["15 fours.", "5 sixes.", "9 extras."] }, facts);
    // Two of these are real lines from Gemini.
    for (const good of [
      "Harbour Herons scored 167 runs in 19.3 overs against Lantern City Lynx, led by Adil Merchanti with 38 runs.",
      "Arjav Lokhil was the pick of the bowlers with 4 wickets for 30 runs. The 5th over yielded 17 runs.",
      "The Herons were all out for 167, and the Lynx need 168.",
    ]) {
      expect([good, problemWith(good)]).toEqual([good, null]);
    }
    for (const bad of [
      "Harbour Herons scored 168 in 20 overs.",
      "Adil Merchanti hit a record 38 for the Herons.",
      "Kabir Zaveri took a brilliant catch for the Lynx.",
      "Harbour Herons won the match by 7 runs.",
      "The partnership of Adil Merchanti and Arjav Lokhil was the key.",
    ]) {
      expect([bad, problemWith(bad)]).not.toEqual([bad, null]);
    }
  });

  it("accepts its own templates as grounded", async () => {
    const app = await startTestApp();
    const matchId = await app.newMatch();
    const state = await playInnings(app, matchId);
    const facts = inningsFacts(state.innings[0]!, state);
    expect(findSummaryProblem(templateSummary(facts), facts)).toBeNull();
    await app.close();
  });
});
