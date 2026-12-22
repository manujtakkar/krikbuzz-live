import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp, type App } from "../src/app";
import { loadEnv } from "../src/env";

let app: App;
beforeAll(async () => {
  app = await createApp({
    ...loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
    DATA_DIR: undefined as never,
  });
});
afterAll(() => app.close());

it("reports ok", async () => {
  const response = await app.http.inject("/api/health");
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
});
