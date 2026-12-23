import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Redis } from "ioredis";
import { AiQuota, quotaDay } from "../src/ai/quota";
import { openDatabase } from "../src/db/client";
import { RedisLease } from "../src/infra/lease";
import { RedisRateLimiter } from "../src/infra/rateLimiter";
import { range, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

/**
 * Needs real servers, so it only runs when both are given:
 *   TEST_REDIS_URL=redis://... TEST_DATABASE_URL=postgres://... npm run test:server
 */
const redisUrl = process.env.TEST_REDIS_URL;
const canRun = Boolean(redisUrl && process.env.TEST_DATABASE_URL);

describe.skipIf(!canRun)("two instances on Postgres and Redis", () => {
  let one: TestApp;
  let two: TestApp;
  beforeAll(async () => {
    one = await startTestApp();
    two = await startTestApp({ env: { DATABASE_URL: one.env.DATABASE_URL } });
  });
  afterAll(async () => {
    await one.close();
    await two.close();
  });

  it("delivers balls bowled on either instance to sockets on both", async () => {
    const matchId = await one.newMatch();
    const sockets = [await TestSocket.open(one, matchId), await TestSocket.open(two, matchId)];
    await Promise.all(range(1, 20).map((n) => (n % 2 ? one : two).bowlBall(matchId)));
    for (const socket of sockets) {
      await socket.waitForSeq(20);
      expect(socket.seqs).toEqual(range(1, 20));
      socket.close();
    }
  });

  it("adds up the reactions of both, and tells each fan at most once a second", async () => {
    const matchId = await one.newMatch();
    const sockets = [await TestSocket.open(one, matchId), await TestSocket.open(two, matchId)];
    const arrivals = sockets.map((socket) => {
      const times: number[] = [];
      socket.ws.on("message", (data) => {
        if (String(data).startsWith('{"type":"reactions"')) times.push(Date.now());
      });
      return times;
    });
    for (const _ of range(1, 3)) {
      for (const socket of sockets) socket.ws.send('{"type":"reaction","reaction":"clap"}');
      await sleep(700);
    }
    const claps = (socket: TestSocket) =>
      socket.ofType("reactions").reduce((sum, { counts }) => sum + (counts.clap ?? 0), 0);
    for (const socket of sockets) await waitFor(() => claps(socket) === 6);
    for (const times of arrivals) {
      times.slice(1).forEach((at, index) => expect(at - times[index]!).toBeGreaterThan(950));
    }
    sockets.forEach((socket) => socket.close());
  });
});

describe.skipIf(!redisUrl)("Redis lease", () => {
  it("has one holder, and passes on when the holder stops renewing", async () => {
    const redis = new Redis(redisUrl!);
    const key = `test:lease:${Date.now()}`;
    const first = new RedisLease(redis, key, 300);
    const second = new RedisLease(redis, key, 300);
    expect(await first.hold()).toBe(true);
    expect(await second.hold()).toBe(false);
    expect(await first.hold()).toBe(true);
    await waitFor(() => second.hold(), 1_000);
    expect(await first.hold()).toBe(false);
    await first.release(); // Not the owner any more, so this must not free it.
    expect(await first.hold()).toBe(false);
    await second.release();
    expect(await first.hold()).toBe(true);
    await redis.quit();
  });
});

describe.skipIf(!redisUrl)("AI quota on Redis", () => {
  it("is shared by two instances, even when their databases differ", async () => {
    const redis = new Redis(redisUrl!);
    await redis.del("krikbuzz:limit:ai:gemini:minute", `krikbuzz:limit:ai:gemini:day:${quotaDay()}`);
    const databases = [await openDatabase({}), await openDatabase({})];
    const limiter = new RedisRateLimiter(redis, { info() {}, warn() {}, error() {} });
    const quotas = databases.map(
      ({ db }) => new AiQuota("gemini", db, limiter, { perMinute: 12, perDay: 450, reservedPerDay: 250 }),
    );
    const taken = await Promise.all(range(1, 30).map((n) => quotas[n % 2]!.take("ask")));
    expect(taken.filter(Boolean)).toHaveLength(12);
    await redis.del("krikbuzz:limit:ai:gemini:minute", `krikbuzz:limit:ai:gemini:day:${quotaDay()}`);
    for (const database of databases) await database.close();
    await redis.quit();
  });
});
