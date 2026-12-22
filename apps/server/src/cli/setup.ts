import { existsSync } from "node:fs";
import { openDatabase, type Database } from "../db/client";
import { loadEnv, type Env } from "../env";
import type { Logger } from "../logger";

export const consoleLog: Logger = {
  info: (details, message) => console.log(message, details),
  warn: (details, message) => console.warn(message, details),
  error: (details, message) => console.error(message, details),
};

/** Loads .env and opens the same database as the server. */
export async function setUpCli(): Promise<{ env: Env; database: Database }> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const env = loadEnv();
  const database = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
  return { env, database };
}
