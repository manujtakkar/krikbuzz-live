import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";

/** Serves the built web app from the same origin. Without a build, only the API is served. */
export async function webRoutes(app: FastifyInstance): Promise<void> {
  const root = findWebBuild();
  if (root) {
    await app.register(fastifyStatic, {
      root,
      cacheControl: false,
      setHeaders(reply, filePath) {
        // Vite puts a content hash in the names of everything under assets/.
        const isHashed = filePath.includes(`${path.sep}assets${path.sep}`);
        void reply.header("cache-control", isHashed ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  }
  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === "GET" && !request.url.startsWith("/api") && !path.extname(request.url);
    if (root && isPage) return reply.sendFile("index.html");
    return reply
      .code(404)
      .send({ error: { code: "not_found", message: "There is nothing at this address." } });
  });
}

function findWebBuild(): string | null {
  // From src/routes in development, or from dist in production.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = ["../../../web/dist", "../../web/dist"].map((each) => path.resolve(here, each));
  return candidates.find((each) => existsSync(path.join(each, "index.html"))) ?? null;
}
