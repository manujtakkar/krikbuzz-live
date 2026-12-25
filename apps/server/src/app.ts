import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import { MATCHES, type BroadcastMessage } from "@krikbuzz/shared";
import { createLlm } from "./ai";
import { AiCache } from "./ai/cache";
import { GuardLog } from "./ai/guardLog";
import type { Llm } from "./ai/llm";
import { Moderator } from "./ai/moderation";
import { openDatabase, type Database } from "./db/client";
import type { Env } from "./env";
import { createHttpServer } from "./http";
import { MemoryBus, RedisBus, type EventBus } from "./infra/bus";
import { LocalLease, RedisLease, type Lease } from "./infra/lease";
import { MemoryRateLimiter, RedisRateLimiter, type RateLimiter } from "./infra/rateLimiter";
import { connectRedis } from "./infra/redis";
import { Hub, type HubOptions } from "./realtime/hub";
import { attachWebSocket } from "./realtime/websocket";
import { askRoutes } from "./routes/ask";
import { authRoutes, createGuards } from "./routes/auth";
import { chatRoutes } from "./routes/chat";
import { checkRoutes } from "./routes/check";
import { cricketRoutes } from "./routes/cricket";
import { healthRoutes } from "./routes/health";
import { matchRoutes } from "./routes/matches";
import { predictionRoutes } from "./routes/predictions";
import { pushRoutes } from "./routes/push";
import { roomRoutes } from "./routes/rooms";
import { seasonRoutes } from "./routes/season";
import { simulateRoutes } from "./routes/simulate";
import { statusRoutes } from "./routes/status";
import { webRoutes } from "./routes/web";
import { AuthService } from "./services/auth";
import { everyRound } from "./services/ballSources";
import { bowlNextBall, type BowledBall, type BowlOptions, type NotDueYet } from "./services/bowling";
import { CommentaryService } from "./services/commentary";
import { BallHistory } from "./services/history";
import { summariseInnings } from "./services/inningsSummary";
import { ensureMatch, forgetOldBalls, getBallsAfter, listMatches } from "./services/matches";
import { Films } from "./services/films";
import { getLeaderboard } from "./services/predictions";
import { createPushSender, PushService, type PushSender } from "./services/push";
import { MatchRunner } from "./services/runner";
import { SeasonStats } from "./services/season";
import { CricketApi } from "./services/cricketApi";
import { MatchVideos } from "./services/matchVideos";
import { WorldService } from "./services/world";
import { StatsImporter } from "./stats/importer";
import { StatsService } from "./stats/service";

const DAY_MS = 24 * 60 * 60_000;
/** When everything is stored, a run is only a few reads from the database. */
const WARM_INTERVAL_MS = 10 * 60_000;
/** At most 6 calls a minute, retries included. */
export const WARM_PAUSE_MS = 20_000;

/** After a start, the matches and the first fans come first. */
const IMPORT_DELAY_MS = 20_000;
const IMPORT_INTERVAL_MS = 3 * 60 * 60_000;

export interface AppOptions {
  /** Starts the timers that bowl the matches. Tests turn them off and bowl by hand. */
  autoBowl?: boolean;
  hub?: HubOptions;
  /** Replaces the providers chosen from the environment. Tests always pass a fake or none. */
  llm?: Llm;
  /** Shortest time between live commentary calls. */
  commentaryGapMs?: number;
  /** How long a chat message waits for AI moderation. Tests make it shorter. */
  moderationWaitMs?: number;
  /** Replaces the real push services in tests. */
  pushSender?: PushSender;
  /** Replaces the provider of real scores in tests. */
  worldFetch?: typeof fetch;
  /** Replaces YouTube in tests. */
  videoFetch?: typeof fetch;
}

export interface App {
  http: FastifyInstance;
  database: Database;
  bus: EventBus;
  hub: Hub;
  bowl(matchId: string, options?: BowlOptions): Promise<BowledBall | NotDueYet>;
  close(): Promise<void>;
}

/** Wires every part of the server together. Does not listen, so tests can choose the port. */
export async function createApp(env: Env, options: AppOptions = {}): Promise<App> {
  const http = await createHttpServer(env);
  const { log } = http;
  const database = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
  const { db, ballDb } = database;
  log.info({ database: database.kind, redis: Boolean(env.REDIS_URL) }, "Storage is ready");
  if (env.NODE_ENV === "production" && database.kind === "pglite") {
    log.warn({}, "DATABASE_URL is not set: using embedded PGlite, which suits a single local instance only");
  }

  const redis: Redis[] = [];
  let bus: EventBus = new MemoryBus();
  let leaseOn = (_job: string, _ttlMs: number): Lease => new LocalLease();
  let limiter: RateLimiter = new MemoryRateLimiter();
  if (env.REDIS_URL) {
    // A subscribed connection cannot run other commands, so pub/sub needs its own.
    const commands = connectRedis(env.REDIS_URL, log);
    const subscriber = connectRedis(env.REDIS_URL, log);
    redis.push(commands, subscriber);
    bus = new RedisBus(commands, subscriber, log);
    leaseOn = (job, ttlMs) => new RedisLease(commands, `krikbuzz:${job}`, ttlMs);
    limiter = new RedisRateLimiter(commands, log);
  }

  /** The time between two balls. Each real match has a pace of its own, so they do not all move at once. */
  function intervalOf(matchId: string): number {
    const position = MATCHES.findIndex(({ id }) => id === matchId);
    return MATCHES[position]?.record ? env.REPLAY_INTERVAL_MS + position * 400 : env.BALL_INTERVAL_MS;
  }

  const quietMs = (matchId: string) => intervalOf(matchId) + 250;
  const history = new BallHistory((matchId, since, limit) => getBallsAfter(db, matchId, since, { limit }));
  const hub = new Hub(db, history, bus, log, { maxSockets: env.MAX_SOCKETS, quietMs, ...options.hub });
  attachWebSocket(http.server, hub);

  for (const { id, title } of MATCHES) await ensureMatch(db, id, title);

  /** Runs work that nothing waits for, and logs its errors. */
  function background(work: Promise<unknown>, failure: string): void {
    work.catch((error: unknown) => log.error({ err: error }, failure));
  }

  /** Publishing never throws: a lost ball is found in the database, and the rest is not critical. */
  async function publish(message: BroadcastMessage): Promise<void> {
    await bus
      .publish(message.matchId, message)
      .catch((error: unknown) => log.warn({ err: error, type: message.type }, "Could not publish"));
  }

  const llm = options.llm ?? createLlm(env, db, limiter, log);
  const cache = new AiCache(db);
  const guard = new GuardLog(db, log);
  const commentary = new CommentaryService({
    db,
    llm,
    cache,
    guard,
    log,
    publish,
    liveGapMs: options.commentaryGapMs,
  });

  const pushSender = createPushSender(env);
  const push = new PushService(db, log, pushSender.publicKey, options.pushSender ?? pushSender.send);

  async function bowl(matchId: string, bowlOptions?: BowlOptions): Promise<BowledBall | NotDueYet> {
    const result = await bowlNextBall(ballDb, matchId, bowlOptions);
    if ("ball" in result) {
      // Only a committed ball is published, and always before anything that depends on it. Nothing
      // waits for Redis to confirm, so a stalled Redis cannot delay the next ball.
      background(publish(result.ball), "Could not publish a ball");
      background(afterBall(result), "Follow-up work failed");
    }
    return result;
  }

  /** Everything here happens after the ball is out, and nothing waits for it. */
  async function afterBall({ ball, settled, innings, state }: BowledBall): Promise<void> {
    background(commentary.onBall(ball), "Commentary failed");
    background(push.notifyWicket(ball), "Wicket alerts failed");
    if (innings.complete) {
      const deps = { db, llm, cache, guard, log, publish };
      background(summariseInnings(deps, ball.matchId, ball.round, innings, state), "Innings summary failed");
      const upTo = ball.seq - Math.ceil((env.KEEP_DAYS * DAY_MS) / intervalOf(ball.matchId));
      background(forgetOldBalls(db, ball.matchId, upTo), "Could not delete old balls");
    }
    if (settled) {
      await publish(settled);
      const leaderboard = await getLeaderboard(db, ball.matchId);
      await publish({ type: "leaderboard", matchId: ball.matchId, leaderboard });
    }
  }

  const runners = MATCHES.map(({ id }) => {
    const lease = leaseOn(`runner:${id}`, 2_000);
    return new MatchRunner(id, (minGapMs) => bowl(id, { minGapMs }), lease, intervalOf(id), log);
  });
  const auth = new AuthService(db, limiter, env.JWT_SECRET);
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) await auth.ensureAdmin(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);

  const guards = createGuards(http, auth);
  healthRoutes(http);
  authRoutes(http, auth, guards);
  matchRoutes(http, db, history, new Films(db, (balls) => commentary.fill(balls)));
  seasonRoutes(http, new SeasonStats(db));
  const cricketApi = new CricketApi(
    env.CRICKET_API_KEY,
    db,
    log,
    env.CRICKET_DAILY_LIMIT,
    options.worldFetch,
  );
  const stats = new StatsService(db);
  const importer = new StatsImporter(db, log);
  const videos = new MatchVideos(db, options.videoFetch);
  cricketRoutes(http, { world: new WorldService(cricketApi), stats, videos, limiter }, guards);
  predictionRoutes(http, db, guards);
  roomRoutes(http, { db, auth, limiter });
  simulateRoutes(http, db, guards, async (matchId, outcome) => {
    const result = await bowl(matchId, { outcome });
    if (!("ball" in result)) throw new Error("A ball without a minimum gap is always due");
    return result.ball;
  });

  const moderator = new Moderator(llm, log, options.moderationWaitMs);
  chatRoutes(http, { db, limiter, moderator, log, publish }, guards);
  askRoutes(http, { db, llm, limiter, stats }, guards);
  pushRoutes(http, db, push, limiter);
  checkRoutes(http, db, limiter);
  statusRoutes(http, { db, hub, guard, env });
  await webRoutes(http);

  // Start only when everything is ready, so the first ball finds every listener in place.
  let warmTimer: NodeJS.Timeout | undefined;
  let importTimer: NodeJS.Timeout | undefined;
  if (options.autoBowl ?? true) {
    for (const runner of runners) runner.start();
    if (env.COMMENTARY_WARMING) warmTimer = keepCommentaryWarm();
    if (env.STATS_IMPORT) importTimer = setTimeout(keepStatsFresh, IMPORT_DELAY_MS);
  }

  /** Reads new real matches now, and looks again every few hours. */
  function keepStatsFresh(): void {
    const lease = leaseOn("stats", 10 * 60_000);
    const run = async () => {
      if (!(await lease.hold())) return;
      if (await importer.run(lease)) stats.forget();
      await lease.release();
    };
    background(run(), "Reading statistics failed");
    importTimer = setInterval(() => {
      // Another instance can have read new files, so the numbers in memory end with each look.
      stats.forget();
      background(run(), "Reading statistics failed");
    }, IMPORT_INTERVAL_MS);
  }

  /** Fills the commentary cache now, and looks again later in case the budget ran out part-way. */
  function keepCommentaryWarm(): NodeJS.Timeout {
    const lease = leaseOn("warm", 120_000);
    const run = async () => {
      const rounds = everyRound(await listMatches(db));
      const result = await commentary.warm(rounds, { pauseMs: WARM_PAUSE_MS, lease });
      log.info(result, "Commentary cache checked");
    };
    background(run(), "Warming the commentary cache failed");
    return setInterval(() => background(run(), "Warming the commentary cache failed"), WARM_INTERVAL_MS);
  }

  return {
    http,
    database,
    bus,
    hub,
    bowl,
    async close() {
      clearInterval(warmTimer);
      clearInterval(importTimer);
      importer.stop();
      commentary.stop();
      await Promise.all(runners.map((runner) => runner.stop()));
      hub.close();
      await http.close();
      await bus.close();
      for (const connection of redis) connection.disconnect();
      await database.close();
    },
  };
}
