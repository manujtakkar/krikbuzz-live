import type { LineVerdict } from "@krikbuzz/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ballFacts, type BallFacts } from "../ai/ballFacts";
import { ENGLISH } from "../ai/english";
import { HINDI } from "../ai/hindi";
import type { Db } from "../db/client";
import { HttpError, rateLimited } from "../errors";
import { parse } from "../http";
import type { RateLimiter } from "../infra/rateLimiter";
import { getBallsAfter, requireMatch } from "../services/matches";

const CHECK_LIMIT = { max: 60, windowMs: 60_000 };
const checkParams = z.object({ id: z.string(), seq: z.coerce.number().int().min(1).max(2_147_483_647) });
const checkBody = z.object({
  text: z.string().trim().min(1, "cannot be empty").max(300, "must be at most 300 characters"),
});

/**
 * Lets anyone play the AI: type a line about a real ball, and get the verdict of the check that every
 * AI line must pass before fans see it. Nothing is stored.
 */
export function checkRoutes(app: FastifyInstance, db: Db, limiter: RateLimiter): void {
  app.post(
    "/api/matches/:id/balls/:seq/check",
    async (request): Promise<LineVerdict & { facts: BallFacts }> => {
      const { id, seq } = parse(checkParams, request.params);
      const { text } = parse(checkBody, request.body);
      const limit = await limiter.hit(`check:${request.clientIp}`, CHECK_LIMIT);
      if (!limit.allowed) throw rateLimited("Too many checks. Try again soon.", limit.retryAfterMs);
      await requireMatch(db, id);
      const [ball] = await getBallsAfter(db, id, seq - 1, { limit: 1 });
      if (ball?.seq !== seq) throw new HttpError(404, "ball_not_found", "That ball has not been bowled.");
      const voice = /\p{Script=Devanagari}/u.test(text) ? HINDI : ENGLISH;
      const facts = ballFacts(ball);
      const problem = voice.findProblem(text, facts);
      return { ok: problem === null, problem, language: voice.language, facts };
    },
  );
}
