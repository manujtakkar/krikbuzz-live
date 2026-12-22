import { describe, expect, it } from "vitest";
import { inningsSummaries } from "../src/db/schema";
import { scriptedFacts } from "../src/services/commentary";
import {
  inningsFacts,
  isGroundedSummary,
  templateSummary,
  type InningsFacts,
} from "../src/services/inningsSummary";
import { getMatch } from "../src/services/matches";
import { FakeLlm } from "./fakeLlm";
import { request, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

describe("warming", () => {
  it("covers every scripted ball in batches of 20 and all summaries, and only fills gaps later", async () => {
    const { CommentaryService } = await import("../src/services/commentary");
    const { AiCache } = await import("../src/ai/cache");
    const app = await startTestApp();
    const { db } = app.database;
    const llm = new FakeLlm((r) => {
      if (r.purpose === "summary") return templateSummary(JSON.parse(r.user) as InningsFacts);
      const input = JSON.parse(r.user) as {
        i: number;
        batter: string;
        bowler: string;
        wicket: object | null;
      }[];
      return {
        lines: input.map((b) => ({
          i: b.i,
          text: b.wicket ? "What a wicket that is!" : `${b.batter} against ${b.bowler}, great contest.`,
        })),
      };
    });
    const silent = { info() {}, warn() {}, error() {} };
    const service = new CommentaryService({
      db,
      llm,
      cache: new AiCache(db),
      log: silent,
      publish: async () => {},
    });
    const total = scriptedFacts(0).size;
    expect(total).toBeGreaterThan(900);
    expect(await service.warm()).toEqual({ total, cached: total });
    expect(llm.count("commentary")).toBe(Math.ceil(total / 20));
    expect(llm.count("summary")).toBe(8); // Two innings in each of the four scripts.
    await service.warm({ firstScript: 2 });
    expect(llm.requests).toHaveLength(Math.ceil(total / 20) + 8);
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

  it("accepts its own templates as grounded", async () => {
    const app = await startTestApp();
    const matchId = await app.newMatch();
    const state = await playInnings(app, matchId);
    const facts = inningsFacts(state.innings[0]!, state);
    expect(isGroundedSummary(templateSummary(facts), facts)).toBe(true);
    await app.close();
  });
});
