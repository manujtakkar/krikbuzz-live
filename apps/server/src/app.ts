import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import { openDatabase, type Database } from "./db/client";
import type { Env } from "./env";
import { createHttpServer } from "./http";
import { MemoryBus, RedisBus, type EventBus } from "./infra/bus";
import { LocalLease, RedisLease, type Lease } from "./infra/lease";
import { connectRedis } from "./infra/redis";
import { healthRoutes } from "./routes/health";
import { matchRoutes } from "./routes/matches";
import { bowlNextBall, type BowledBall, type BowlOptions, type NotDueYet } from "./services/bowling";
import { DEMO_MATCH_ID, ensureMatch } from "./services/matches";
import { MatchRunner } from "./services/runner";

export interface AppOptions {
  /** Starts the timer that bowls the demo match. Tests turn it off and bowl by hand. */
  autoBowl?: boolean;
}

export interface App {
  http: FastifyInstance;
  database: Database;
  bus: EventBus;
  bowl(matchId: string, options?: BowlOptions): Promise<BowledBall | NotDueYet>;
  close(): Promise<void>;
}

/** Wires every part of the server together. Does not listen, so tests can choose the port. */
export async function createApp(env: Env, options: AppOptions = {}): Promise<App> {
  const http = await createHttpServer(env);
  const { log } = http;
  const database = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
  const { db } = database;

  const redis: Redis[] = [];
  let bus: EventBus = new MemoryBus();
  let lease: Lease = new LocalLease();
  if (env.REDIS_URL) {
    // A subscribed connection cannot run other commands, so pub/sub needs its own.
    const commands = connectRedis(env.REDIS_URL, log);
    const subscriber = connectRedis(env.REDIS_URL, log);
    redis.push(commands, subscriber);
    bus = new RedisBus(commands, subscriber, log);
    lease = new RedisLease(commands);
  }

  await ensureMatch(db, DEMO_MATCH_ID, "Floodlit T20: Lynx v Herons");

  async function bowl(matchId: string, bowlOptions?: BowlOptions): Promise<BowledBall | NotDueYet> {
    const result = await bowlNextBall(db, matchId, bowlOptions);
    if ("ball" in result) {
      // The ball is committed. If publishing fails, the hub finds the ball in the database.
      await bus
        .publish(matchId, result.ball)
        .catch((error: unknown) =>
          log.warn({ err: error, seq: result.ball.seq }, "Could not publish a ball"),
        );
    }
    return result;
  }

  const runner = new MatchRunner(
    (minGapMs) => bowl(DEMO_MATCH_ID, { minGapMs }),
    lease,
    env.BALL_INTERVAL_MS,
    log,
  );
  if (options.autoBowl ?? true) runner.start();

  healthRoutes(http);
  matchRoutes(http, db);

  return {
    http,
    database,
    bus,
    bowl,
    async close() {
      await runner.stop();
      await http.close();
      await bus.close();
      for (const connection of redis) connection.disconnect();
      await database.close();
    },
  };
}
