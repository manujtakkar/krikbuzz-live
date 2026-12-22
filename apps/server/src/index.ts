import { existsSync } from "node:fs";
import { createApp } from "./app";
import { loadEnv } from "./env";

if (existsSync(".env")) process.loadEnvFile(".env");
else if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const env = loadEnv();
const app = await createApp(env);
await app.http.listen({ port: env.PORT, host: "::" });

let closing = false;
async function shutDown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  app.http.log.info({ signal }, "Shutting down");
  // Never hang a deploy: leave after 8 seconds even if something refuses to close.
  setTimeout(() => process.exit(1), 8_000).unref();
  await app.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutDown("SIGTERM"));
process.on("SIGINT", () => void shutDown("SIGINT"));
process.on("unhandledRejection", (error) => app.http.log.error({ err: error }, "Unhandled rejection"));
