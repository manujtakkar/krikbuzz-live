import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import type { CommentaryMessage } from "@krikbuzz/shared";
import { aiCache, aiRejections, balls } from "../src/db/schema";
import { FakeLlm, linesFor } from "./fakeLlm";
import { range, request, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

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
    const llm = new FakeLlm((r) => linesFor(r, (b) => `No run, as ${b.bowler} keeps ${b.batter} quiet.`));
    app = await startTestApp({ llm, commentaryGapMs: 0 });
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await app.bowlBall(matchId, { outcome: "0" });
    await waitFor(() => socket.ofType("commentary").length === 2);
    expect(socket.balls[0]!.commentary).toBeNull();
    const [first, line] = socket.ofType("commentary") as [CommentaryMessage, CommentaryMessage];
    expect(first).toMatchObject({ ballSeq: 1, source: "template" });
    expect(line).toMatchObject({ ballSeq: 1, source: "ai", text: expect.stringContaining("Fraser-McGurk") });
    expect(await storedLine(matchId, 1)).toMatchObject({ commentary: line.text, commentarySource: "ai" });
    // Hindi came with the first message and is still there after the English line changed.
    expect(first.textHi).toContain("मैकगर्क");
    expect(line).toMatchObject({ textHi: first.textHi, sourceHi: "template" });

    const late = await TestSocket.open(app, matchId, 0);
    await late.waitForSeq(1);
    expect(late.balls[0]).toMatchObject({
      commentary: line.text,
      commentarySource: "ai",
      commentaryHi: first.textHi,
      shot: { stroke: expect.any(String) },
    });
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
    // Both attempts are kept as evidence of what the check stopped.
    const refused = await app.database.db.select().from(aiRejections);
    expect(refused).toHaveLength(2);
    expect(refused[0]).toMatchObject({ purpose: "commentary", problem: expect.stringContaining("100") });
    expect(refused[0]!.text).toContain("Kohli");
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
