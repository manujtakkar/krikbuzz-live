import type { FastifyInstance } from "fastify";
import type { SeasonStats } from "../services/season";
import type { WorldService } from "../services/world";
import type { MatchParams } from "./matches";

export function seasonRoutes(app: FastifyInstance, season: SeasonStats, world: WorldService): void {
  app.get<MatchParams>("/api/matches/:id/season", async (request) => season.get(request.params.id));
  app.get("/api/world", async () => world.get());
}
