import type { FastifyInstance, FastifyRequest } from "fastify";
import type { User } from "@krikbuzz/shared";
import { z } from "zod";
import { forbidden } from "../errors";
import { parse } from "../http";
import type { AuthService } from "../services/auth";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by the `requireUser` and `requireAdmin` hooks. Read it with `userOf`. */
    user: User | null;
  }
}

/** The same rule as a browser's own email field, so the form and the server never disagree. */
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ pattern: z.regexes.html5Email, error: "must be a valid email address" }));
const loginBody = z.object({ email, password: z.string().min(1).max(200) });
// Unknown fields such as `role` are dropped by Zod.
const signupBody = z.object({
  email,
  password: z.string().min(6, "must be at least 6 characters").max(200),
  name: z.string().trim().min(1, "is required").max(80, "must be at most 80 characters"),
});

export interface Guards {
  requireUser(request: FastifyRequest): Promise<void>;
  requireAdmin(request: FastifyRequest): Promise<void>;
}

/** Hooks for `onRequest`, which runs before the body is read. */
export function createGuards(app: FastifyInstance, auth: AuthService): Guards {
  app.decorateRequest("user", null);
  const requireUser = async (request: FastifyRequest) => {
    request.user = await auth.authenticate(request.headers.authorization);
  };
  return {
    requireUser,
    async requireAdmin(request) {
      await requireUser(request);
      if (request.user?.role !== "admin") throw forbidden("Only an admin can do this.");
    },
  };
}

export function userOf(request: FastifyRequest): User {
  if (!request.user) throw new Error("This route is missing an auth guard");
  return request.user;
}

export function authRoutes(app: FastifyInstance, auth: AuthService, guards: Guards): void {
  app.post("/api/auth/signup", async (request, reply) => {
    const session = await auth.signup(parse(signupBody, request.body), request.clientIp);
    return reply.code(201).send(session);
  });
  app.post("/api/auth/login", async (request) =>
    auth.login(parse(loginBody, request.body), request.clientIp),
  );
  app.get("/api/me", { onRequest: guards.requireUser }, async (request) => ({ user: userOf(request) }));
}
