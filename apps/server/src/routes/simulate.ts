import type { FastifyInstance } from "fastify";
import { FORCED_OUTCOMES, type BallMessage, type ForcedOutcome } from "@krikbuzz/shared";
import { z } from "zod";
import type { Db } from "../db/client";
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
    await requireMatch(db, request.params.id);
    const { count, outcome } = parse(simulateBody, request.body);
    const balls: BallMessage[] = [];
    for (let index = 0; index < count; index++) balls.push(await bowl(request.params.id, outcome));
    return { balls };
  });
}
