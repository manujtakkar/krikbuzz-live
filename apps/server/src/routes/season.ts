import type { FastifyInstance } from "fastify";
import type { SeasonStats } from "../services/season";
import type { MatchParams } from "./matches";

export function seasonRoutes(app: FastifyInstance, season: SeasonStats): void {
  app.get<MatchParams>("/api/matches/:id/season", async (request) => season.get(request.params.id));
}
