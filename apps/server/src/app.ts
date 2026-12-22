import type { FastifyInstance } from "fastify";
import { openDatabase, type Database } from "./db/client";
import type { Env } from "./env";
import { createHttpServer } from "./http";
import { healthRoutes } from "./routes/health";

export interface App {
  http: FastifyInstance;
  database: Database;
  close(): Promise<void>;
}

/** Wires every part of the server together. Does not listen, so tests can choose the port. */
export async function createApp(env: Env): Promise<App> {
  const database = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
  const http = await createHttpServer(env);
  healthRoutes(http);
  return {
    http,
    database,
    async close() {
      await http.close();
      await database.close();
    },
  };
}
