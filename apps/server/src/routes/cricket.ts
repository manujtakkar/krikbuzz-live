import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { WorldMatchPage } from "@krikbuzz/shared";
import { HttpError, rateLimited } from "../errors";
import { parse } from "../http";
import type { RateLimiter } from "../infra/rateLimiter";
import type { MatchVideos } from "../services/matchVideos";
import type { WorldService } from "../services/world";
import type { StatsService } from "../stats/service";
import type { Guards } from "./auth";

const id = z.string().regex(/^[\w-]{1,60}$/, "is not valid");
const byId = z.object({ id });
const seasonQuery = z.object({ season: z.string().max(20).optional() });
const searchQuery = z.object({ q: z.string().trim().min(2, "needs at least 2 letters").max(60) });
const videoBody = z.object({ url: z.string().max(300).nullable() });
/** Each new page can cost one of the few requests of the day, so one visitor cannot use them all. */
const PAGE_LIMIT = { max: 40, windowMs: 10 * 60_000 };
const STATS_LIMIT = { max: 240, windowMs: 60_000 };

function found<T>(page: T | null, what: string): T {
  if (page === null) throw new HttpError(404, "not_found", `This ${what} was not found.`);
  return page;
}

/** Real cricket: live scores from CricketData, and statistics from Cricsheet. All of it is public. */
export function cricketRoutes(
  app: FastifyInstance,
  deps: { world: WorldService; stats: StatsService; videos: MatchVideos; limiter: RateLimiter },
  guards: Guards,
): void {
  const { world, stats, videos, limiter } = deps;
  async function limit(ip: string, kind: "page" | "stats"): Promise<void> {
    const result = await limiter.hit(`cricket:${kind}:${ip}`, kind === "page" ? PAGE_LIMIT : STATS_LIMIT);
    if (!result.allowed) throw rateLimited("Too many pages at once. Try again soon.", result.retryAfterMs);
  }

  app.get("/api/world", async () => world.get());
  app.get("/api/world/matches/:id", async (request) => {
    const { id } = parse(byId, request.params);
    await limit(request.clientIp, "page");
    const page = found(await world.match(id), "match");
    return { ...page, video: await videos.get(id) } satisfies WorldMatchPage;
  });
  app.put("/api/world/matches/:id/video", { onRequest: guards.requireAdmin }, async (request) => {
    const { id } = parse(byId, request.params);
    return { video: await videos.set(id, parse(videoBody, request.body).url) };
  });
  app.get("/api/world/series/:id", async (request) => {
    const { id } = parse(byId, request.params);
    await limit(request.clientIp, "page");
    return found(await world.series(id), "series");
  });

  app.get("/api/stats", async () => stats.overview());
  app.get("/api/stats/search", async (request) => {
    const { q } = parse(searchQuery, request.query);
    await limit(request.clientIp, "stats");
    return stats.search(q);
  });
  app.get("/api/stats/rankings/:id", async (request) => {
    await limit(request.clientIp, "stats");
    return found(await stats.rankings(parse(byId, request.params).id), "competition");
  });
  app.get("/api/stats/competitions/:id", async (request) => {
    await limit(request.clientIp, "stats");
    const { season } = parse(seasonQuery, request.query);
    return found(await stats.competitionPage(parse(byId, request.params).id, season || null), "competition");
  });
  app.get("/api/stats/players/:id", async (request) => {
    await limit(request.clientIp, "stats");
    return found(await stats.player(parse(byId, request.params).id), "player");
  });
  app.get("/api/stats/teams/:id", async (request) => {
    await limit(request.clientIp, "stats");
    return found(await stats.team(parse(byId, request.params).id), "team");
  });
  app.get("/api/stats/games/:id", async (request) => {
    await limit(request.clientIp, "stats");
    return found(await stats.game(parse(byId, request.params).id), "match");
  });
}
