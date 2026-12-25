import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client";
import { HttpError, rateLimited } from "../errors";
import { parse } from "../http";
import type { RateLimiter } from "../infra/rateLimiter";
import type { AuthService } from "../services/auth";
import { refuseRudeName, shownName } from "./auth";
import { createRoom, getRoom, joinRoom, requirePlace, requireRoom } from "../services/rooms";
import type { MatchParams } from "./matches";

const ROOMS_PER_IP = { max: 30, windowMs: 10 * 60_000 };
type RoomParams = { Params: { code: string } };

const joinBody = z.object({ name: shownName.optional() });

export function roomRoutes(
  app: FastifyInstance,
  { db, auth, limiter }: { db: Db; auth: AuthService; limiter: RateLimiter },
): void {
  app.post<MatchParams>("/api/matches/:id/rooms", async (request, reply) => {
    const limit = await limiter.hit(`rooms:${request.clientIp}`, ROOMS_PER_IP);
    if (!limit.allowed) throw rateLimited("Too many new rooms. Try again later.", limit.retryAfterMs);
    const code = await createRoom(db, request.params.id);
    return reply.code(201).send({ room: await getRoom(db, code) });
  });

  app.get<RoomParams>("/api/rooms/:code", async (request) => ({
    room: await getRoom(db, request.params.code),
  }));

  /** With a token, that fan joins. Without one, a name is enough, and the answer has a token for this phone. */
  app.post<RoomParams>("/api/rooms/:code/join", async (request, reply) => {
    const { name } = parse(joinBody, request.body ?? {});
    const { code } = await requireRoom(db, request.params.code);
    const { authorization } = request.headers;
    if (authorization) {
      const user = await auth.authenticate(authorization);
      await requirePlace(db, code);
      await joinRoom(db, code, user.id);
      return { room: await getRoom(db, code), session: null };
    }
    if (!name) throw new HttpError(400, "invalid_input", "name: is required");
    refuseRudeName(name);
    await requirePlace(db, code);
    const session = await auth.createGuest(request.clientIp, name);
    await joinRoom(db, code, session.user.id);
    return reply.code(201).send({ room: await getRoom(db, code), session });
  });
}
