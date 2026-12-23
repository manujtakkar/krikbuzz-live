import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CrowdMessage } from "@krikbuzz/shared";
import { Crowd, type CrowdPart } from "../src/realtime/crowd";
import { DeliveryTimes } from "../src/realtime/deliveryTimes";
import { readFanMessage } from "../src/realtime/fanMessages";
import { range, request, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

const part = (instanceId: string, watching: number, waves = {}): CrowdPart => ({
  type: "crowd_part",
  matchId: "demo",
  instanceId,
  watching,
  waves,
});

describe("counting over several instances", () => {
  it("adds up fans on every instance and forgets one that went silent", () => {
    const crowd = new Crowd("demo", "a");
    expect(crowd.merge(part("a", 3), 0)).toMatchObject({ type: "crowd", watching: 3 });
    expect(crowd.merge(part("b", 4), 1_000)).toMatchObject({ watching: 7 });
    expect(crowd.merge(part("b", 5), 2_000)).toMatchObject({ watching: 8 });
    // Instance b has now been silent for more than 12 s.
    expect(crowd.merge(part("a", 3), 14_500)).toMatchObject({ watching: 3 });
  });

  it("stays silent when nothing changed, apart from a heartbeat for the other instances", () => {
    const crowd = new Crowd("demo", "a");
    expect(crowd.takePart(0, 10_000)).toBeNull();
    expect(crowd.takePart(2, 11_000)).toMatchObject({ watching: 2, waves: {} });
    expect(crowd.takePart(2, 12_000)).toBeNull();
    expect(crowd.takePart(2, 16_000)).toMatchObject({ watching: 2 });
    expect(crowd.merge(part("a", 2), 11_000)).not.toBeNull();
    expect(crowd.merge(part("a", 2), 16_000)).toBeNull(); // A heartbeat is not news for fans.
    expect(crowd.takePart(0, 17_000)).toMatchObject({ watching: 0 });
    expect(crowd.takePart(0, 60_000)).toBeNull();
  });

  it("sends each wave once, however many there are", () => {
    const crowd = new Crowd("demo", "a");
    for (const _ of range(1, 500)) crowd.wave("6");
    crowd.wave("OUT");
    expect(crowd.takePart(1, 0)).toMatchObject({ waves: { 6: 500, OUT: 1 } });
    expect(crowd.takePart(1, 1_000)).toBeNull();
  });
});

it("reads only a proper wave or reaction from a client", () => {
  expect(readFanMessage('{"type":"wave","placard":"6"}')).toEqual({ type: "wave", placard: "6" });
  expect(readFanMessage('{"type":"reaction","reaction":"fire"}')).toEqual({
    type: "reaction",
    reaction: "fire",
  });
  for (const raw of [
    "",
    "null",
    "not json",
    '{"type":"wave"}',
    '{"type":"wave","placard":"<b>"}',
    '{"type":"ball","seq":1}',
    '["wave","6"]',
    '{"type":"reaction","reaction":"🔥"}',
    '{"type":"reaction","placard":"6"}',
    '{"type":"reactions","counts":{"fire":1000}}',
  ]) {
    expect([raw, readFanMessage(raw)]).toEqual([raw, null]);
  }
});

it("reports the median, the 95th percentile and the slowest delivery of the last 200", () => {
  const times = new DeliveryTimes();
  expect(times.report()).toEqual({ balls: 0, medianMs: null, p95Ms: null, maxMs: null });
  for (const ms of [9_999, ...range(1, 200)]) times.add(ms);
  expect(times.report()).toEqual({ balls: 200, medianMs: 100, p95Ms: 190, maxMs: 200 });
});

describe("over real sockets", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startTestApp({ hub: { crowdMs: 50 } });
  });
  afterAll(() => app.close());
  const lastCrowd = (socket: TestSocket): CrowdMessage | undefined => socket.ofType("crowd").at(-1);

  it("tells every fan how many are watching, as fans come and go", async () => {
    const matchId = await app.newMatch();
    const first = await TestSocket.open(app, matchId);
    await waitFor(() => lastCrowd(first)?.watching === 1);
    const others = await Promise.all(range(1, 4).map(() => TestSocket.open(app, matchId)));
    for (const socket of [first, ...others]) await waitFor(() => lastCrowd(socket)?.watching === 5);
    for (const socket of others.slice(0, 3)) socket.close();
    await waitFor(() => lastCrowd(first)?.watching === 2);
    others[3]!.close();
    first.close();
  });

  it("shows a placard to everyone once, and ignores floods and nonsense", async () => {
    const matchId = await app.newMatch();
    const [fan, friend] = [await TestSocket.open(app, matchId), await TestSocket.open(app, matchId)];
    for (const _ of range(1, 30)) fan.ws.send('{"type":"wave","placard":"6"}');
    friend.ws.send("not json");
    friend.ws.send('{"type":"ball","seq":99}');
    const waved = (socket: TestSocket) =>
      socket.ofType("crowd").reduce((total, message) => total + (message.waves["6"] ?? 0), 0);
    await waitFor(() => waved(friend) > 0 && waved(fan) > 0);
    await sleep(200);
    // 30 taps in one burst count as one, because of the shortest time between two waves.
    expect([waved(fan), waved(friend)]).toEqual([1, 1]);
    // Nothing a client sends can look like a ball, and the live feed goes on.
    await app.bowlMany(matchId, 2);
    await friend.waitForSeq(2);
    expect(friend.seqs).toEqual([1, 2]);
    fan.close();
    friend.close();
  });
});

describe("numbers and checks that anyone can try", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startTestApp({ hub: { crowdMs: 50 } });
  });
  afterAll(() => app.close());

  it("GET /api/status shows the live numbers and no secrets", async () => {
    const socket = await TestSocket.open(app, "demo");
    const elsewhere = await TestSocket.open(app, "ind-sa-2024");
    await app.bowlMany("demo", 3);
    await socket.waitForSeq(3);
    await waitFor(() => socket.ofType("crowd").length > 0);
    const { status, body } = await request(app, "GET", "/api/status");
    expect(status).toBe(200);
    expect(body).toMatchObject({
      instance: expect.stringMatching(/^[0-9a-f]{8}$/),
      lastBall: { seq: 3, agoMs: expect.any(Number) },
      sockets: 2, // On this server, for all matches.
      watching: 1,
      delivery: { balls: 3, medianMs: expect.any(Number), maxMs: expect.any(Number) },
      ai: { requestsToday: 0, dailyLimit: 450, reservedForFans: 250, accepted: 0, refused: 0, latest: [] },
    });
    expect(body.delivery.maxMs).toBeLessThan(1_000);
    expect(JSON.stringify(body)).not.toContain(app.env.JWT_SECRET);
    socket.close();
    elsewhere.close();
  });

  it("POST /balls/:seq/check gives the verdict that the AI would get", async () => {
    const matchId = await app.newMatch();
    const ball = await app.bowlBall(matchId, { outcome: "4" });
    const check = (text: unknown, seq: number | string = 1) =>
      request(app, "POST", `/api/matches/${matchId}/balls/${seq}/check`, { body: { text } });

    const good = await check(`What a boundary from ${ball.batter}!`);
    expect(good.status).toBe(200);
    expect(good.body).toMatchObject({
      ok: true,
      problem: null,
      language: "en",
      facts: { batter: ball.batter, bowler: ball.bowler, runs: 4 },
    });
    const invented = await check(`${ball.batter} moves to 54 with a boundary.`);
    expect(invented.body).toMatchObject({ ok: false, problem: expect.stringContaining("54") });
    expect((await check("कोहली का चौका!")).body).toMatchObject({ ok: false, language: "hi" });

    expect((await check("")).status).toBe(400);
    expect((await check("x".repeat(301))).status).toBe(400);
    expect((await check("Four!", "abc")).status).toBe(400);
    expect((await check("Four!", 2)).body.error.code).toBe("ball_not_found");
    expect(
      (await request(app, "POST", "/api/matches/nope/balls/1/check", { body: { text: "Four!" } })).status,
    ).toBe(404);
  });

  it("limits how often one address can check", async () => {
    const matchId = await app.newMatch();
    await app.bowlBall(matchId);
    const statuses = await Promise.all(
      range(1, 70).map(() =>
        request(app, "POST", `/api/matches/${matchId}/balls/1/check`, { body: { text: "What a shot!" } }),
      ),
    );
    const refused = statuses.filter(({ status }) => status === 429);
    expect(refused.length).toBeGreaterThanOrEqual(10);
    expect(refused[0]!.headers.get("retry-after")).toMatch(/^[1-9]\d*$/);
  });
});
