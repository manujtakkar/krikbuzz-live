import { expect, it } from "vitest";
import { shortNameOf } from "@krikbuzz/shared";
import { olderKeys } from "../src/ai/ballFacts";
import { AiCache } from "../src/ai/cache";
import type { Round } from "../src/services/ballSources";
import { roundFacts } from "../src/services/commentary";
import { FakeLlm } from "./fakeLlm";
import { startTestApp } from "./helpers";
import {
  asked,
  ballsIn,
  demoRounds,
  firstRound,
  goodModel,
  goodReply,
  isHindi,
  serviceWith,
  type Asked,
} from "./warmingHelpers";

it("covers every scripted ball in both languages, 20 at a time, and all summaries, once", async () => {
  const app = await startTestApp();
  const { db } = app.database;
  const llm = goodModel();
  const perRound = demoRounds().map((round) => roundFacts("en", round).size);
  const total = 2 * perRound.reduce((sum, count) => sum + count, 0);
  expect(total).toBeGreaterThan(1_800);
  expect(await serviceWith(db, llm).warm(demoRounds())).toEqual({ total, stored: total });
  const calls = 2 * perRound.reduce((sum, count) => sum + Math.ceil(count / 20), 0);
  expect(llm.count("commentary")).toBeLessThanOrEqual(calls);
  expect(llm.count("summary")).toBe(8); // Two innings in each of the four scripts.

  // After a restart nothing has to be written again.
  const second = goodModel();
  expect(await serviceWith(db, second).warm(demoRounds(3))).toEqual({ total, stored: total });
  expect(second.requests).toHaveLength(0);
  await app.close();
});

it("starts with the match that is being played, in both languages, before it goes on to the next", async () => {
  const app = await startTestApp();
  const llm = goodModel();
  const [playing] = demoRounds(3) as [Round];
  await serviceWith(app.database.db, llm).warm(demoRounds(3));
  const calls = Math.ceil(roundFacts("en", playing).size / 20);
  const order = asked(llm).map(isHindi);
  expect(order.slice(0, 2 * calls + 1)).toEqual([
    ...Array<boolean>(calls).fill(true),
    ...Array<boolean>(calls).fill(false),
    true,
  ]);
  const [first] = roundFacts("en", playing).values();
  expect(asked(llm).find((r) => !isHindi(r))!.user).toContain(shortNameOf(first!.batter));
  await app.close();
});

it("writes for balls without any AI line first, and renews lines in an older style after that", async () => {
  const app = await startTestApp();
  const { db } = app.database;
  const cache = new AiCache(db);
  // As on the live app after a change of style: all of English is there in the old one, and no Hindi.
  const english = [...roundFacts("en", firstRound).values()];
  for (const facts of english) {
    const line = facts.wicket ? "What a wicket that is!" : `${facts.batter} against ${facts.bowler}.`;
    await cache.set(olderKeys("en", facts)[0]!, line);
  }
  const llm = goodModel();
  const { total, stored } = await serviceWith(db, llm).warm([firstRound]);
  expect(stored).toBe(total);
  const calls = Math.ceil(english.length / 20);
  expect(asked(llm).map(isHindi)).toEqual([
    ...Array<boolean>(calls).fill(true),
    ...Array<boolean>(calls).fill(false),
  ]);
  await app.close();
});

it("sends a refused line back with the reason, together with others, so few calls are needed", async () => {
  const app = await startTestApp();
  // Every fifth line is refused, until the model is told why.
  const llm = new FakeLlm((r) => {
    if (isHindi(r) || r.purpose === "summary") return goodReply(r);
    const lines = (JSON.parse(r.user) as Asked).map((b) => ({
      i: b.i,
      text:
        b.i % 5 === 0 && !b.refused
          ? `Another one from ${b.bowler}.`
          : b.wicket
            ? "What a wicket that is!"
            : `${b.batter} against ${b.bowler}, great contest.`,
    }));
    return { lines };
  });
  const { stored, total } = await serviceWith(app.database.db, llm).warm([firstRound]);
  expect(stored).toBe(total);
  const english = roundFacts("en", firstRound).size;
  const calls = ballsIn(asked(llm).filter((r) => !isHindi(r)));
  // 20% more balls to write about, so 20% more calls. One retry per batch would have doubled them.
  expect(calls.length).toBeLessThanOrEqual(Math.ceil((english * 1.2) / 20) + 1);
  const again = calls.flat().filter((ball) => ball.refused);
  expect(again.length).toBeGreaterThan(40);
  expect(again.every((ball) => ball.refused!.includes('"another" is not in the facts'))).toBe(true);
  await app.close();
});
