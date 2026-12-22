import type { FastifyInstance } from "fastify";
import { BUCKETS, OVERS_PER_INNINGS } from "@krikbuzz/shared";
import { z } from "zod";
import type { Db } from "../db/client";
import { parse } from "../http";
import { requireMatch } from "../services/matches";
import { createPrediction, getLeaderboard, getUserPredictions } from "../services/predictions";
import { userOf, type Guards } from "./auth";
import type { MatchParams } from "./matches";

const predictionBody = z.object({
  innings: z.union([z.literal(1), z.literal(2)], "must be 1 or 2"),
  over: z.number().int().min(1).max(OVERS_PER_INNINGS),
  bucket: z.enum(BUCKETS, `must be one of ${BUCKETS.join(", ")}`),
});

export function predictionRoutes(app: FastifyInstance, db: Db, guards: Guards): void {
  const asUser = { onRequest: guards.requireUser };

  app.post<MatchParams>("/api/matches/:id/predictions", asUser, async (request, reply) => {
    await requireMatch(db, request.params.id);
    const input = parse(predictionBody, request.body);
    const prediction = await createPrediction(db, userOf(request).id, request.params.id, input);
    return reply.code(201).send({ prediction });
  });

  app.get<MatchParams>("/api/matches/:id/predictions/me", asUser, async (request) => {
    await requireMatch(db, request.params.id);
    return { predictions: await getUserPredictions(db, userOf(request).id, request.params.id) };
  });

  app.get<MatchParams>("/api/matches/:id/leaderboard", async (request) => {
    await requireMatch(db, request.params.id);
    return { leaderboard: await getLeaderboard(db, request.params.id) };
  });
}
