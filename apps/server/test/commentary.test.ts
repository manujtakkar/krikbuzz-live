import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  createMatchState,
  FORCED_OUTCOMES,
  nextDelivery,
  type CommentaryMessage,
  type ForcedOutcome,
} from "@krikbuzz/shared";
import { ballFacts, findCommentaryProblem, templateLine } from "../src/ai/commentary";
import { findUngroundedClaim } from "../src/ai/validate";
import { aiCache, balls } from "../src/db/schema";
import { FakeLlm, linesFor } from "./fakeLlm";
import { range, request, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

const factsFor = (outcome: ForcedOutcome) => ballFacts(nextDelivery(createMatchState("lcl"), 1, outcome));

describe("validation", () => {
  const four = factsFor("4"); // Ball 0.1, Ishvar Talekar on strike
  const bowler = four.bowler.split(" ").at(-1)!;

  it.each([
    `Talekar finds the boundary off ${bowler}!`,
    `FOUR! Lovely from Ishvar Talekar, and ${bowler}'s start is a costly one.`.replace("one", "affair"),
    "4 runs to Talekar on ball 0.1, and the crowd is up.",
  ])("accepts %s", (line) => {
    expect(findCommentaryProblem(line, four)).toBeNull();
  });

  it.each([
    ["an invented number", "Talekar moves to 54 with that boundary."],
    ["an invented number word", "That is fifty for Talekar with a boundary!"],
    ["a player not on this ball", "Talekar finds the boundary, and Zaveri smiles."],
    ["a player in lower case", "Talekar finds the boundary, watched by zaveri."],
    ["a real player in mid-sentence", "Talekar hits a boundary like Kohli would."],
    ["a real player at the start", "Kohli would be proud of that boundary."],
    ["the wrong result", "SIX! Talekar sends it all the way."],
    ["a wicket that did not happen", "Talekar is caught, a big wicket!"],
    ["a detail the feed does not know", "Talekar drives through covers for a boundary."],
    ["too much text", `Talekar ${"plays on and on ".repeat(20)}`],
  ])("rejects %s", (_name, line) => {
    expect(findCommentaryProblem(line, four)).not.toBeNull();
  });

  it("requires a wicket to be mentioned, with the right kind", () => {
    const caught = factsFor("caught");
    const fielder = caught.wicket!.fielder!.split(" ").at(-1)!;
    expect(findCommentaryProblem(`Caught by ${fielder}! Talekar is gone.`, caught)).toBeNull();
    expect(findCommentaryProblem("Talekar has a think about that.", caught)).toBe("missing wicket");
    expect(findCommentaryProblem("LBW! Talekar has to go.", caught)).not.toBeNull();
  });

  it("keeps every template inside the facts", () => {
    for (const outcome of FORCED_OUTCOMES) {
      const facts = factsFor(outcome);
      const names = [facts.batter, facts.bowler, facts.wicket?.playerOut, facts.wicket?.fielder].filter(
        (n) => n != null,
      );
      const numbers = [facts.runs, facts.batRuns, ...(facts.boundary ? [facts.boundary] : [])];
      for (const variant of range(0, 3)) {
        const digits = templateLine(facts, variant).match(/\d+/g) ?? [];
        expect(digits.every((value) => numbers.includes(Number(value)))).toBe(true);
        expect(findUngroundedClaim(templateLine(facts, variant), { names, numbers }) ?? "").not.toMatch(
          /^(player|number)/,
        );
      }
    }
  });
});

describe("commentary service", () => {
  let app: TestApp;
  afterEach(() => app.close());

  const storedLine = async (matchId: string, seq: number) =>
    (
      await app.database.db
        .select()
        .from(balls)
        .where(and(eq(balls.matchId, matchId), eq(balls.seq, seq)))
    )[0]!;

  it("says something true at once, then swaps in the AI line, saves it and replays it", async () => {
    const llm = new FakeLlm((r) =>
      linesFor(r, (b) => `No run as ${b.bowler} wins that battle with ${b.batter}.`),
    );
    app = await startTestApp({ llm, commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await app.bowlBall(matchId, { outcome: "0" });
    await waitFor(() => socket.ofType("commentary").length === 2);
    expect(socket.balls[0]!.commentary).toBeNull();
    const [first, line] = socket.ofType("commentary") as [CommentaryMessage, CommentaryMessage];
    expect(first).toMatchObject({ ballSeq: 1, source: "template" });
    expect(line).toMatchObject({ ballSeq: 1, source: "ai", text: expect.stringContaining("Talekar") });
    expect(await storedLine(matchId, 1)).toMatchObject({ commentary: line.text, commentarySource: "ai" });

    const late = await TestSocket.open(app, matchId, 0);
    await late.waitForSeq(1);
    expect(late.balls[0]).toMatchObject({ commentary: line.text, commentarySource: "ai" });
    const rest = await request(app, "GET", `/api/matches/${matchId}/balls?since=0`);
    expect(rest.body.balls[0].commentary).toBe(line.text);

    // The same ball in another match costs no second call.
    const other = await app.newMatch();
    await app.bowlBall(other, { outcome: "0" });
    await waitFor(async () => (await storedLine(other, 1)).commentary !== null);
    expect(await storedLine(other, 1)).toMatchObject({ commentary: line.text, commentarySource: "ai" });
    expect(llm.count("commentary")).toBe(1);
    socket.close();
    late.close();
  });

  it("asks once more after an invented fact, then uses a template that is not labelled as AI", async () => {
    const llm = new FakeLlm((r) =>
      linesFor(r, (b) => `${b.batter} brings up his 100 in front of Virat Kohli.`),
    );
    app = await startTestApp({ llm, commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    await app.bowlBall(matchId, { outcome: "4" });
    await waitFor(() => llm.count("commentary") === 2);
    await sleep(50);
    const row = await storedLine(matchId, 1);
    expect(row.commentarySource).toBe("template");
    expect(row.commentary).not.toMatch(/100|Kohli/);
    expect(llm.count("commentary")).toBe(2);
    expect(await app.database.db.select().from(aiCache)).toHaveLength(0);
  });

  it.each<[string, () => Promise<object>]>([
    ["slow", () => sleep(3_000).then(() => ({ lines: [] }))],
    ["failing", async () => new Error("model is down")],
  ])("never delays a ball when the model is %s", async (_name, reply) => {
    app = await startTestApp({ llm: new FakeLlm(reply), commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    const startedAt = Date.now();
    await app.bowlMany(matchId, 12);
    await socket.waitForSeq(12);
    expect(Date.now() - startedAt).toBeLessThan(1_500);
    expect(socket.seqs).toEqual(range(1, 12));
    // Every ball has its template at once, whatever the model does.
    await waitFor(() => socket.ofType("commentary").length === 12);
    expect(socket.ofType("commentary").every((message) => message.source === "template")).toBe(true);
    socket.close();
  });
});
