import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import type { CommentaryMessage } from "@krikbuzz/shared";
import { olderKeys, type BallFacts } from "../src/ai/ballFacts";
import { AiCache } from "../src/ai/cache";
import { GuardLog } from "../src/ai/guardLog";
import type { LlmRequest } from "../src/ai/llm";
import { balls } from "../src/db/schema";
import { roundFacts } from "../src/services/commentary";
import { FakeLlm, linesFor } from "./fakeLlm";
import { startTestApp, waitFor } from "./helpers";
import { asked, ballsIn, demoRounds, firstRound, goodModel, serviceWith, silent } from "./warmingHelpers";

it.each<[string, (r: LlmRequest) => object | string]>([
  ["is always refused", (r) => linesFor(r, () => "Virat Kohli hits his 100th six!")],
  ["cannot be read", () => "Sorry, I cannot do that."],
])("gives up after three tries when the answer %s", async (_name, reply) => {
  const app = await startTestApp();
  const llm = new FakeLlm(reply);
  const service = serviceWith(app.database.db, llm);
  expect((await service.warm(demoRounds())).stored).toBe(0);
  // Two rounds can hold the same ball, which is asked about only once.
  const rounds = (["en", "hi"] as const).flatMap((language) =>
    demoRounds().map((round) => roundFacts(language, round)),
  );
  const different = new Set(rounds.flatMap((facts) => [...facts.keys()]));
  expect(ballsIn(asked(llm)).flat()).toHaveLength(3 * different.size);
  const calls = llm.count("commentary");
  await service.warm(demoRounds());
  expect(llm.count("commentary")).toBe(calls);
  await app.close();
});

it("keeps an answer that cannot be read as evidence, because it costs a call too", async () => {
  const app = await startTestApp();
  const { db } = app.database;
  const service = serviceWith(db, new FakeLlm(() => '{"lines": [{"i": 0, "text": "तालेकर ने'));
  await service.warm([firstRound]);
  await waitFor(async () => (await new GuardLog(db, silent).report()).refused > 0);
  const { latest } = await new GuardLog(db, silent).report();
  expect(latest[0]).toMatchObject({
    problem: "the whole answer could not be read",
    text: expect.stringContaining("तालेकर"),
  });
  await app.close();
});

it("still writes a live line for a ball that no script has, while it prepares the others", async () => {
  const app = await startTestApp();
  const matchId = await app.newMatch();
  const ball = await app.bowlBall(matchId, { outcome: "stumped" });
  const published: CommentaryMessage[] = [];
  const service = serviceWith(app.database.db, goodModel(), published);
  const warming = service.warm(demoRounds(), { pauseMs: 5 });
  await service.onBall(ball);
  expect(published.map((message) => message.source)).toEqual(["template", "ai"]);
  service.stop();
  await warming;
  await app.close();
});

it("spends no live call on a ball that warming will cover, so the budget lasts for both languages", async () => {
  const app = await startTestApp();
  const matchId = await app.newMatch();
  const llm = goodModel();
  const service = serviceWith(app.database.db, llm);
  llm.available = false; // The app starts on a day when the budget is already used up.
  await service.warm(demoRounds());
  llm.available = true; // A new day begins, and warming will only look again in some minutes.
  for (const ball of await app.bowlMany(matchId, 3)) await service.onBall(ball);
  expect(llm.count("commentary")).toBe(0);
  // Nobody else will write about a ball that the admin forced.
  await service.onBall(await app.bowlBall(matchId, { outcome: "stumped" }));
  expect(llm.count("commentary")).toBe(1);
  await app.close();
});

it("drops and rewrites a stored line that no longer passes the check", async () => {
  const llm = goodModel();
  const app = await startTestApp({ llm, commentaryGapMs: 0 });
  const { db } = app.database;
  const matchId = await app.newMatch();
  const [[key, facts], [secondKey, secondFacts]] = [...roundFacts("en", firstRound)] as [
    [string, BallFacts],
    [string, BallFacts],
  ];
  // The first line was stored under the older key and is fine. The second one invents a streak.
  const cache = new AiCache(db);
  const oldLine = `${facts.bowler} to ${facts.batter}, and what a contest.`;
  await cache.set(olderKeys("en", facts)[1]!, oldLine);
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

it("lets everything else go first after a few balls, so that it never holds up a match", async () => {
  const app = await startTestApp();
  const llm = goodModel();
  llm.available = false;
  let turns = 0;
  let isDone = false;
  const count = () => {
    turns += 1;
    if (!isDone) setImmediate(count);
  };
  setImmediate(count);
  const { total } = await serviceWith(app.database.db, llm).warm(demoRounds());
  isDone = true;
  expect(total).toBeGreaterThan(1_000);
  expect(turns).toBeGreaterThan(total / 10);
  await app.close();
});
