import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Llm } from "../ai/llm";
import type { Db } from "../db/client";
import { rateLimited } from "../errors";
import { parse } from "../http";
import type { RateLimiter } from "../infra/rateLimiter";
import { answerQuestion } from "../services/ask";
import { getSummaries } from "../services/inningsSummary";
import { requireMatch } from "../services/matches";
import type { StatsService } from "../stats/service";
import { userOf, type Guards } from "./auth";
import type { MatchParams } from "./matches";

const ASK_LIMIT = { max: 10, windowMs: 60_000 };
const askBody = z.object({
  question: z.string().trim().min(1, "cannot be empty").max(300, "must be at most 300 characters"),
});

export function askRoutes(
  app: FastifyInstance,
  deps: { db: Db; llm: Llm; limiter: RateLimiter; stats: StatsService },
  guards: Guards,
): void {
  app.post<MatchParams>("/api/matches/:id/ask", { onRequest: guards.requireUser }, async (request) => {
    await requireMatch(deps.db, request.params.id);
    const { question } = parse(askBody, request.body);
    const limit = await deps.limiter.hit(`ask:${userOf(request).id}`, ASK_LIMIT);
    if (!limit.allowed) throw rateLimited("You are asking too fast. Try again soon.", limit.retryAfterMs);
    return answerQuestion({ ...deps, log: app.log }, request.params.id, question);
  });

  app.get<MatchParams>("/api/matches/:id/summaries", async (request) => {
    await requireMatch(deps.db, request.params.id);
    return { summaries: await getSummaries(deps.db, request.params.id) };
  });
}
