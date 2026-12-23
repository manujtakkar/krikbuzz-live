import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client";
import { rateLimited } from "../errors";
import { parse } from "../http";
import type { RateLimiter } from "../infra/rateLimiter";
import { requireMatch } from "../services/matches";
import { isPushEndpoint, type PushService } from "../services/push";
import type { MatchParams } from "./matches";

const SUBSCRIBE_LIMIT = { max: 100, windowMs: 10 * 60_000 };
const endpoint = z.string().max(1_000).refine(isPushEndpoint, "is not a known push service");
const base64Url = z
  .string()
  .regex(/^[\w-]+=*$/)
  .max(200);
const subscribeBody = z.object({ endpoint, keys: z.object({ p256dh: base64Url, auth: base64Url }) });

/** No account is needed: watching is open to everyone, and an alert is part of watching. */
export function pushRoutes(app: FastifyInstance, db: Db, push: PushService, limiter: RateLimiter): void {
  app.get("/api/push/config", async () => ({ publicKey: push.publicKey }));

  app.post<MatchParams>("/api/matches/:id/push", async (request, reply) => {
    await requireMatch(db, request.params.id);
    const target = parse(subscribeBody, request.body);
    const limit = await limiter.hit(`push:${request.clientIp}`, SUBSCRIBE_LIMIT);
    if (!limit.allowed) throw rateLimited("Too many requests. Try again later.", limit.retryAfterMs);
    await push.subscribe(request.params.id, target);
    return reply.code(201).send({ ok: true });
  });

  app.delete<MatchParams>("/api/matches/:id/push", async (request) => {
    await push.unsubscribe(request.params.id, parse(z.object({ endpoint }), request.body).endpoint);
    return { ok: true };
  });
}
