import type { FastifyInstance } from "fastify";
import { findMatch, FORCED_OUTCOMES, type BallMessage, type ForcedOutcome } from "@krikbuzz/shared";
import { z } from "zod";
import type { Db } from "../db/client";
import { badRequest } from "../errors";
import { parse } from "../http";
import { requireMatch } from "../services/matches";
import type { Guards } from "./auth";
import type { MatchParams } from "./matches";

const simulateBody = z
  .object({
    count: z.number().int().min(1).max(6).default(1),
    outcome: z.enum(FORCED_OUTCOMES, `must be one of ${FORCED_OUTCOMES.join(", ")}`).optional(),
  })
  .nullish()
  .transform((body) => body ?? { count: 1, outcome: undefined });

export function simulateRoutes(
  app: FastifyInstance,
  db: Db,
  guards: Guards,
  bowl: (matchId: string, outcome?: ForcedOutcome) => Promise<BallMessage>,
): void {
  app.post<MatchParams>("/api/matches/:id/simulate", { onRequest: guards.requireAdmin }, async (request) => {
    const { id } = request.params;
    await requireMatch(db, id);
    const { count, outcome } = parse(simulateBody, request.body);
    if (outcome && findMatch(id)?.record) {
      throw badRequest("This match was really played, so nobody can choose what happens. Leave out outcome.");
    }
    const balls: BallMessage[] = [];
    for (let index = 0; index < count; index++) balls.push(await bowl(id, outcome));
    return { balls };
  });
}
