import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DailyBudget } from "../src/ai/budget";
import { ProviderChain } from "../src/ai/chain";
import type { LlmRequest } from "../src/ai/llm";
import { pickGeminiModel, pickGroqModel, ProviderError, type Provider } from "../src/ai/providers";
import { openDatabase, type Database } from "../src/db/client";
import { aiUsage } from "../src/db/schema";
import { range, sleep } from "./helpers";

let database: Database;
beforeAll(async () => {
  database = await openDatabase({});
});
afterAll(() => database.close());

const silent = { info() {}, warn() {}, error() {} };
const ask: LlmRequest = { purpose: "ask", system: "", user: "", maxTokens: 10, timeoutMs: 300 };

function provider(name: string, answer: () => Promise<string>): Provider & { calls: number } {
  return {
    name,
    calls: 0,
    complete() {
      this.calls += 1;
      return answer();
    },
  };
}
const fail = (status: number) => async () => {
  throw new ProviderError(status, null, "nope");
};
async function chain(...providers: Provider[]) {
  await database.db.delete(aiUsage);
  return new ProviderChain(providers, new DailyBudget(database.db, 100), silent);
}

describe("provider chain", () => {
  it("uses the first provider when it works", async () => {
    const [first, second] = [provider("a", async () => "one"), provider("b", async () => "two")];
    expect(await (await chain(first, second)).complete(ask)).toBe("one");
    expect(second.calls).toBe(0);
  });

  it("moves on at once after a 429, and leaves that provider alone for a while", async () => {
    const [first, second] = [provider("a", fail(429)), provider("b", async () => "two")];
    const llm = await chain(first, second);
    expect(await llm.complete(ask)).toBe("two");
    expect(await llm.complete(ask)).toBe("two");
    expect(first.calls).toBe(1);
  });

  it("retries a 500 once, then rests", async () => {
    const first = provider("a", fail(500));
    const llm = await chain(first);
    await expect(llm.complete(ask)).rejects.toThrow();
    expect(first.calls).toBe(2);
    expect(llm.isAvailable()).toBe(false);
  });

  it("recovers when the retry works", async () => {
    let calls = 0;
    const flaky = provider("a", async () => {
      if (++calls === 1) throw new ProviderError(503, null, "busy");
      return "ok";
    });
    expect(await (await chain(flaky)).complete(ask)).toBe("ok");
  });

  it("keeps the total time limit, even if a provider never answers", async () => {
    const stuck = provider("a", () => new Promise(() => {}));
    const second = provider("b", async () => "two");
    const startedAt = Date.now();
    expect(await (await chain(stuck, second)).complete(ask)).toBe("two");
    const allStuck = await chain(provider("c", () => new Promise(() => {})));
    await expect(allStuck.complete(ask)).rejects.toThrow();
    expect(Date.now() - startedAt).toBeLessThan(900);
    await sleep(0);
  });
});

describe("daily budget", () => {
  it("never allows more than the limit, even in parallel or from two instances", async () => {
    await database.db.delete(aiUsage);
    const budgets = [new DailyBudget(database.db, 7), new DailyBudget(database.db, 7)];
    const taken = await Promise.all(range(1, 20).map((n) => budgets[n % 2]!.take()));
    expect(taken.filter(Boolean)).toHaveLength(7);
    await budgets[0]!.take();
    expect(budgets[0]!.isSpent).toBe(true);
  });

  it("allows nothing when set to 0", async () => {
    expect(await new DailyBudget(database.db, 0).take()).toBe(false);
  });
});

describe("choosing a model", () => {
  it("prefers the newest stable Gemini Flash-Lite", () => {
    const model = (name: string, methods = ["generateContent"]) => ({
      name: `models/${name}`,
      supportedGenerationMethods: methods,
    });
    const models = [
      model("gemini-3.8-flash"),
      model("gemini-3.1-flash-lite"),
      model("gemini-3.5-flash-lite"),
      model("gemini-4-flash-lite-preview"),
      model("gemini-flash-latest"),
      model("gemini-9-flash-lite", ["embedContent"]),
    ];
    expect(pickGeminiModel(models)).toBe("gemini-3.5-flash-lite");
    expect(pickGeminiModel([model("gemini-3.6-flash"), model("gemini-3.8-flash")])).toBe("gemini-3.8-flash");
    expect(pickGeminiModel([])).toBeNull();
  });

  it("prefers a small active Groq model", () => {
    const ids = ["whisper-large-v3", "llama-3.3-70b-versatile", "openai/gpt-oss-20b", "llama-3.1-8b-instant"];
    expect(pickGroqModel(ids.map((id) => ({ id })))).toBe("openai/gpt-oss-20b");
    expect(pickGroqModel(ids.map((id) => ({ id, active: !id.startsWith("openai") })))).toBe(
      "llama-3.1-8b-instant",
    );
    expect(pickGroqModel([{ id: "whisper-large-v3" }])).toBeNull();
  });
});
