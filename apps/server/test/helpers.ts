import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import pg from "pg";
import type { BallMessage } from "@krikbuzz/shared";
import { createApp, type App, type AppOptions } from "../src/app";
import { loadEnv, type Env } from "../src/env";
import type { BowlOptions } from "../src/services/bowling";
import { ensureMatch } from "../src/services/matches";

export const ADMIN = { email: "admin@example.com", password: "admin-password-1" };

export interface TestApp extends App {
  url: string;
  env: Env;
  /** Creates a match of its own, so tests in one file do not affect each other. */
  newMatch(): Promise<string>;
  bowlBall(matchId: string, options?: BowlOptions): Promise<BallMessage>;
  bowlMany(matchId: string, count: number): Promise<BallMessage[]>;
}

/**
 * Starts the real server on a free port with an empty database: in-memory PGlite by default, or a
 * new database on the server in TEST_DATABASE_URL.
 */
export async function startTestApp(options: AppOptions & { env?: NodeJS.ProcessEnv } = {}): Promise<TestApp> {
  const { env: extraEnv, ...appOptions } = options;
  const env = loadEnv({
    NODE_ENV: "test",
    LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "silent",
    DATABASE_URL: await createPostgresDatabase(),
    REDIS_URL: process.env.TEST_REDIS_URL,
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
    ...extraEnv,
  });
  const inMemory = { ...env, DATA_DIR: extraEnv?.DATA_DIR ?? (undefined as unknown as string) };
  const app = await createApp(inMemory, { autoBowl: false, ...appOptions });
  await app.http.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.http.server.address() as AddressInfo;

  const bowlBall = async (matchId: string, bowlOptions?: BowlOptions) => {
    const result = await app.bowl(matchId, bowlOptions);
    if (!("ball" in result)) throw new Error("Expected a ball");
    return result.ball;
  };
  return {
    ...app,
    env,
    url: `http://127.0.0.1:${port}`,
    bowlBall,
    async newMatch() {
      const id = `test-${randomUUID().slice(0, 8)}`;
      await ensureMatch(app.database.db, id, "Test match");
      return id;
    },
    async bowlMany(matchId, count) {
      const bowled: BallMessage[] = [];
      for (let index = 0; index < count; index++) bowled.push(await bowlBall(matchId));
      return bowled;
    },
  };
}

async function createPostgresDatabase(): Promise<string | undefined> {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) return undefined;
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const client = new pg.Client({ connectionString: base });
  await client.connect();
  await client.query(`CREATE DATABASE ${name}`);
  await client.end();
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
}

export interface JsonResponse {
  status: number;
  headers: Headers;
  // Tests read many different shapes from one helper.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export async function request(
  app: TestApp,
  method: string,
  path: string,
  options: { body?: unknown; token?: string } = {},
): Promise<JsonResponse> {
  const response = await fetch(app.url + path, {
    method,
    headers: {
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

export const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for a condition");
    await sleep(10);
  }
}

let userCount = 0;
export async function newFan(app: TestApp, name = "Asha"): Promise<{ token: string; id: string }> {
  const email = `fan${++userCount}-${randomUUID().slice(0, 6)}@example.com`;
  const { status, body } = await request(app, "POST", "/api/auth/signup", {
    body: { email, password: "correct-horse", name },
  });
  if (status !== 201) throw new Error(`Signup failed: ${JSON.stringify(body)}`);
  return { token: body.token, id: body.user.id };
}

export async function adminToken(app: TestApp): Promise<string> {
  return (await request(app, "POST", "/api/auth/login", { body: ADMIN })).body.token;
}
