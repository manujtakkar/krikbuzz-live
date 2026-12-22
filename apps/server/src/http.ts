import Fastify, { LogController, type FastifyError, type FastifyInstance } from "fastify";
import helmet from "@fastify/helmet";
import type { z } from "zod";
import type { Env } from "./env";
import { badRequest, HttpError } from "./errors";

/** Creates Fastify with the shared error format, JSON parsing and security headers. */
export async function createHttpServer(env: Env): Promise<FastifyInstance> {
  const app = Fastify({
    // Trust only our own proxies, so clients cannot forge their IP with X-Forwarded-For.
    trustProxy: (_address, hop) => hop < env.TRUST_PROXY,
    bodyLimit: 32 * 1024,
    logger: {
      level: env.LOG_LEVEL,
      redact: ["req.headers.authorization"],
      ...(env.NODE_ENV === "development" ? { transport: { target: "pino-pretty" } } : {}),
    },
    logController: new LogController({ disableRequestLogging: true }),
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'", "ws:", "wss:"],
        imgSrc: ["'self'", "data:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        // Lets the production build run over plain http on localhost.
        upgradeInsecureRequests: null,
      },
    },
  });

  // Fastify rejects an empty JSON body by default, but POST /simulate allows one.
  const parseJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
    if (body === "") done(null, undefined);
    else void parseJson(request, body as string, done);
  });

  app.setErrorHandler((error: FastifyError | HttpError, request, reply) => {
    if (error instanceof HttpError) {
      return reply
        .code(error.statusCode)
        .headers(error.headers)
        .send({ error: { code: error.code, message: error.message } });
    }
    // Errors that Fastify raises itself, such as malformed JSON or a body that is too large.
    if (error.statusCode && error.statusCode < 500) {
      return reply
        .code(error.statusCode)
        .send({ error: { code: "invalid_request", message: "The request could not be read." } });
    }
    request.log.error({ err: error, url: request.url }, "Request failed");
    return reply
      .code(500)
      .send({ error: { code: "internal_error", message: "Something went wrong. Try again." } });
  });

  return app;
}

/** Validates untrusted input. Throws a 400 that names the first field that is wrong. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const field = issue.path.join(".");
  throw badRequest(field ? `${field}: ${issue.message}` : issue.message);
}
