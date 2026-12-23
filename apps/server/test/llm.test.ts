import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderChain } from "../src/ai/chain";
import type { LlmRequest } from "../src/ai/llm";
import { pickGeminiModel, pickGroqModel, ProviderError, type Provider } from "../src/ai/providers";
import { AiQuota, quotaDay, requestsToday } from "../src/ai/quota";
import { openDatabase, type Database } from "../src/db/client";
import { aiUsage } from "../src/db/schema";
import { MemoryRateLimiter } from "../src/infra/rateLimiter";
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
type Limits = { perMinute?: number; perDay?: number; reservedPerDay?: number };
const quotaOf = (limits: Limits, name = "a") =>
  new AiQuota(name, database.db, new MemoryRateLimiter(), {
    perMinute: 1_000,
    perDay: 1_000,
    reservedPerDay: 0,
    ...limits,
  });
/** Providers in their order, each with a quota of its own. */
const chainOf = (...providers: [Provider, Limits?][]) =>
  new ProviderChain(
    providers.map(([each, limits = {}]) => ({ provider: each, quota: quotaOf(limits, each.name) })),
    silent,
  );
async function chain(...providers: Provider[]) {
  await database.db.delete(aiUsage);
  return chainOf(...providers.map((each): [Provider] => [each]));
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
    expect(llm.isAvailable("ask")).toBe(false);
  });

  it("recovers when the retry works", async () => {
    let calls = 0;
    const flaky = provider("a", async () => {
      if (++calls === 1) throw new ProviderError(503, null, "busy");
      return "ok";
    });
    expect(await (await chain(flaky)).complete(ask)).toBe("ok");
  });

  describe("when a request hangs", () => {
    /** The first request never ends. Those after it take 20 ms. */
    const hanging = () => {
      let calls = 0;
      return provider("a", () => (++calls === 1 ? new Promise(() => {}) : sleep(20).then(() => "second")));
    };

    it("sends another after half of the time, and does not hold the slow one against the provider", async () => {
      const first = hanging();
      const llm = await chain(first);
      for (let round = 0; round < 3; round++) {
        const started = Date.now();
        expect(await llm.complete(ask)).toBe("second");
        expect(Date.now() - started).toBeLessThan(290);
      }
      expect(first.calls).toBe(4);
      expect(llm.isAvailable("ask")).toBe(true);
    });

    it("takes the first answer after all when that comes sooner", async () => {
      const texts = ["first", "second"];
      const slow = provider("a", () => {
        const text = texts.shift()!;
        return sleep(text === "first" ? 190 : 200).then(() => text);
      });
      expect(await (await chain(slow)).complete(ask)).toBe("first");
      expect(slow.calls).toBe(2);
    });

    it("sends no second one for commentary, or when another provider can take over", async () => {
      const [alone, first, second] = [hanging(), hanging(), provider("b", async () => "other")];
      await expect((await chain(alone)).complete({ ...ask, purpose: "commentary" })).rejects.toThrow();
      expect(alone.calls).toBe(1);
      expect(await (await chain(first, second)).complete(ask)).toBe("other");
      expect(first.calls).toBe(1);
    });
  });

  it("goes to the next provider for a request that is too large, but keeps the first for smaller ones", async () => {
    const small = provider("a", async () => "one");
    const [first, second] = [provider("a", fail(413)), provider("b", async () => "two")];
    const llm = await chain(first, second);
    expect(await llm.complete(ask)).toBe("two");
    expect(first.calls).toBe(1);
    first.complete = small.complete;
    expect(await llm.complete(ask)).toBe("one");
  });

  it("uses the second provider when the first reaches its limit for the day", async () => {
    await database.db.delete(aiUsage);
    const [first, second] = [provider("a", async () => "one"), provider("b", async () => "two")];
    const llm = chainOf([first, { perDay: 2 }], [second, { perDay: 3 }]);
    const answers: string[] = [];
    for (let index = 0; index < 5; index++) answers.push(await llm.complete(ask));
    expect(answers).toEqual(["one", "one", "two", "two", "two"]);
    // Both are at their limit now, so nobody is asked any more.
    expect(llm.isAvailable("ask")).toBe(true);
    await expect(llm.complete(ask)).rejects.toThrow("limit");
    expect(llm.isAvailable("ask")).toBe(false);
    expect([first.calls, second.calls]).toEqual([2, 3]);
    expect(await requestsToday(database.db)).toBe(5);
  });

  it("uses the second provider when the first reaches its limit for the minute", async () => {
    await database.db.delete(aiUsage);
    const [first, second] = [provider("a", async () => "one"), provider("b", async () => "two")];
    const llm = chainOf([first, { perMinute: 1 }], [second]);
    expect([await llm.complete(ask), await llm.complete(ask)]).toEqual(["one", "two"]);
  });

  it("keeps the requests that are reserved for fans at each provider", async () => {
    await database.db.delete(aiUsage);
    const [first, second] = [provider("a", async () => "one"), provider("b", async () => "two")];
    const llm = chainOf(
      [first, { perDay: 3, reservedPerDay: 2 }],
      [second, { perDay: 2, reservedPerDay: 1 }],
    );
    const commentary: LlmRequest = { ...ask, purpose: "commentary" };
    expect([await llm.complete(commentary), await llm.complete(commentary)]).toEqual(["one", "two"]);
    await expect(llm.complete(commentary)).rejects.toThrow("limit");
    expect(await llm.complete(ask)).toBe("one");
  });

  it("keeps the total time limit, even if a provider never answers", async () => {
    // Long enough that a busy computer cannot use up the second provider's share of the time.
    const request = { ...ask, timeoutMs: 800 };
    const stuck = provider("a", () => new Promise(() => {}));
    const second = provider("b", async () => "two");
    const startedAt = Date.now();
    expect(await (await chain(stuck, second)).complete(request)).toBe("two");
    expect(Date.now() - startedAt).toBeLessThan(800);
    const allStuck = await chain(provider("c", () => new Promise(() => {})));
    const askedAt = Date.now();
    await expect(allStuck.complete(request)).rejects.toThrow();
    expect(Date.now() - askedAt).toBeLessThan(1_100);
    await sleep(0);
  });
});

describe("AI quota", () => {
  beforeEach(async () => {
    await database.db.delete(aiUsage);
  });
  const takeMany = async (quota: AiQuota, purpose: LlmRequest["purpose"], count: number) =>
    (await Promise.all(range(1, count).map(() => quota.take(purpose)))).filter(Boolean).length;

  it("never allows more than the daily limit, even in parallel or from two instances", async () => {
    // Separate memory limiters, so this proves that the database alone is enough.
    const quotas = [quotaOf({ perDay: 7 }), quotaOf({ perDay: 7 })];
    const taken = await Promise.all(range(1, 20).map((n) => quotas[n % 2]!.take("ask")));
    expect(taken.filter(Boolean)).toHaveLength(7);
    await quotas[0]!.take("ask");
    expect(quotas[0]!.isOpen("ask")).toBe(false);
  });

  it("keeps the daily count when the limiter forgets, as after a restart", async () => {
    expect(await takeMany(quotaOf({ perDay: 5 }), "ask", 5)).toBe(5);
    expect(await takeMany(quotaOf({ perDay: 5 }), "ask", 5)).toBe(0);
  });

  it("keeps 250 of 450 daily requests for moderation and Ask", async () => {
    const limits = { perDay: 450, reservedPerDay: 250 };
    const quota = quotaOf(limits);
    expect((await takeMany(quota, "commentary", 150)) + (await takeMany(quota, "summary", 150))).toBe(200);
    expect(quota.isOpen("commentary")).toBe(false);
    expect(quota.isOpen("moderation")).toBe(true);
    // A new instance with an empty limiter still knows it, from the database.
    expect(await quotaOf(limits).take("commentary")).toBe(false);
    expect((await takeMany(quota, "moderation", 200)) + (await takeMany(quota, "ask", 200))).toBe(250);
  });

  it("allows 12 a minute, and gives background work at most half", async () => {
    const quota = quotaOf({ perMinute: 12 });
    expect(await takeMany(quota, "commentary", 20)).toBe(6);
    expect(await takeMany(quota, "ask", 20)).toBe(6);
    expect(quota.isOpen("ask")).toBe(false);
  });

  it("stops the request before it reaches the provider", async () => {
    const model = provider("a", async () => "one");
    const llm = chainOf([model, { perDay: 1 }]);
    expect(await llm.complete(ask)).toBe("one");
    await expect(llm.complete(ask)).rejects.toThrow("limit");
    expect(model.calls).toBe(1);
  });

  it("allows nothing when set to 0", async () => {
    expect(await quotaOf({ perDay: 0 }).take("ask")).toBe(false);
  });

  it("opens again when the provider's day begins, not 24 hours after the first request", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T07:30:00Z") });
    try {
      const quota = quotaOf({ perDay: 3 });
      expect(await takeMany(quota, "ask", 5)).toBe(3);
      expect(quota.isOpen("ask")).toBe(false);
      vi.setSystemTime(new Date("2026-12-23T08:01:00Z"));
      expect(await takeMany(quota, "ask", 5)).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts a new day at midnight Pacific time, when Gemini does", () => {
    expect(quotaDay(new Date("2026-12-23T07:59:00Z"))).toBe("2026-12-22");
    expect(quotaDay(new Date("2026-12-23T08:01:00Z"))).toBe("2026-12-23");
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
