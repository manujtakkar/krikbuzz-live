import { afterEach, describe, expect, it, vi } from "vitest";
import { newFan, request, startTestApp, type TestApp } from "./helpers";

const GEMINI = { GEMINI_API_KEY: "test-key-one", GEMINI_MODEL: "gemini-3.5-flash-lite" };
const GROQ = { GROQ_API_KEY: "test-key-two", GROQ_MODEL: "openai/gpt-oss-20b" };
/** The rules do not know what to do with this one, so a model is asked. */
const QUESTION = "Who has scored over 20 runs?";

type Reply = () => Response | Promise<Response>;
const says = (answer: object) => JSON.stringify(answer);
const geminiSays =
  (answer: object): Reply =>
  () =>
    Response.json({ candidates: [{ content: { parts: [{ text: says(answer) }] } }] });
const groqSays =
  (answer: object): Reply =>
  () =>
    Response.json({ choices: [{ message: { content: says(answer) } }] });
const fails =
  (status: number): Reply =>
  () =>
    new Response("fake failure", { status });

/** Puts a fake network in front of both providers. No test ever reaches a real one. */
function fakeProviders(gemini: Reply, groq: Reply = fails(500)): { calls: string[]; keys: unknown[] } {
  const seen = { calls: [] as string[], keys: [] as unknown[] };
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (input: string | URL, init?: RequestInit) => {
    const { hostname } = new URL(input);
    if (hostname === "127.0.0.1") return realFetch(input, init);
    const isGemini = hostname === "generativelanguage.googleapis.com";
    seen.calls.push(isGemini ? "gemini" : hostname === "api.groq.com" ? "groq" : hostname);
    const headers = init?.headers as Record<string, string>;
    seen.keys.push(headers["x-goog-api-key"] ?? headers["authorization"]);
    return Promise.resolve(isGemini ? gemini() : groq());
  });
  return seen;
}

let app: TestApp | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  await app?.close();
});
/** Without Redis, so that each test counts its own requests. `redis.test.ts` checks the shared count. */
const start = async (env: NodeJS.ProcessEnv) =>
  (app = await startTestApp({ env: { REDIS_URL: "", ...env }, moderationWaitMs: 3_000 }));

async function ask(server: TestApp) {
  const { token } = await newFan(server);
  return request(server, "POST", "/api/matches/demo/ask", { token, body: { question: QUESTION } });
}
async function chat(server: TestApp, text: string) {
  const { token } = await newFan(server);
  return request(server, "POST", "/api/matches/demo/chat", { token, body: { text } });
}

const CHOICE = { function: "current_score", args: {} };

describe("when Gemini fails", () => {
  it("asks Groq after one more try, with its own key", async () => {
    const seen = fakeProviders(fails(503), groqSays(CHOICE));
    const { status, body } = await ask(await start({ ...GEMINI, ...GROQ }));
    expect(status).toBe(200);
    expect(body).toMatchObject({ grounded: true, source: "current_score" });
    expect(seen.calls).toEqual(["gemini", "gemini", "groq"]);
    expect(seen.keys).toEqual(["test-key-one", "test-key-one", "Bearer test-key-two"]);
  });

  it("goes straight to Groq while Gemini rests after a 429", async () => {
    const seen = fakeProviders(fails(429), groqSays(CHOICE));
    const server = await start({ ...GEMINI, ...GROQ });
    for (let count = 0; count < 3; count++) expect((await ask(server)).body.grounded).toBe(true);
    expect(seen.calls).toEqual(["gemini", "groq", "groq", "groq"]);
  });

  it("does not wait for a Gemini that never answers", async () => {
    const seen = fakeProviders(() => new Promise(() => {}), groqSays(CHOICE));
    const server = await start({ ...GEMINI, ...GROQ });
    const startedAt = Date.now();
    expect((await ask(server)).body.grounded).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(6_000);
    expect(seen.calls).toEqual(["gemini", "groq"]);
  });

  it("lets Groq moderate the chat", async () => {
    fakeProviders(fails(500), groqSays({ allowed: false, reason: "threat" }));
    const { status, body } = await chat(await start({ ...GEMINI, ...GROQ }), "we know where you live");
    expect(status).toBe(422);
    expect(body.error.code).toBe("message_blocked");
  });
});

it("uses Groq when Gemini has reached our limit, and counts both", async () => {
  const seen = fakeProviders(geminiSays(CHOICE), groqSays(CHOICE));
  const limits = { AI_DAILY_BUDGET: "2", AI_RESERVED_PER_DAY: "2", GROQ_DAILY_BUDGET: "2" };
  const server = await start({ ...GEMINI, ...GROQ, ...limits });
  for (let count = 0; count < 4; count++) expect((await ask(server)).body.grounded).toBe(true);
  expect(seen.calls).toEqual(["gemini", "gemini", "groq", "groq"]);
  expect((await request(server, "GET", "/api/status")).body.ai).toMatchObject({
    requestsToday: 4,
    dailyLimit: 4,
  });
  // Nobody is left to ask, so the fan gets a refusal and not an error.
  expect(await ask(server)).toMatchObject({ status: 200, body: { grounded: false } });
  expect(seen.calls).toHaveLength(4);
});

describe("without GROQ_API_KEY", () => {
  it("works as before when Gemini answers", async () => {
    const seen = fakeProviders(geminiSays(CHOICE));
    expect((await ask(await start(GEMINI))).body.grounded).toBe(true);
    expect(seen.calls).toEqual(["gemini"]);
  });

  it("falls back to the rules and the local filter when Gemini fails", async () => {
    const seen = fakeProviders(fails(500));
    // An empty value counts as not set, as in .env.example.
    const server = await start({ ...GEMINI, GROQ_API_KEY: "" });
    expect(await ask(server)).toMatchObject({ status: 200, body: { grounded: false, source: "refusal" } });
    expect((await chat(server, "what a catch")).status).toBe(201);
    expect((await chat(server, "chutiya umpire")).status).toBe(422);
    expect(seen.calls).toEqual(["gemini", "gemini"]);
  });
});
