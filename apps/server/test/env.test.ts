import { expect, it } from "vitest";
import { loadEnv } from "../src/env";

const secret = "x".repeat(32);

it("starts with no configuration in development", () => {
  const env = loadEnv({});
  expect(env).toMatchObject({ NODE_ENV: "development", PORT: 3000 });
  expect(env.DATABASE_URL).toBeUndefined();
});

it("treats empty strings as missing", () => {
  expect(loadEnv({ REDIS_URL: "", GEMINI_API_KEY: " " })).toMatchObject({
    REDIS_URL: undefined,
    GEMINI_API_KEY: undefined,
  });
});

it("refuses to start in production without a strong JWT secret", () => {
  expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
  expect(() => loadEnv({ NODE_ENV: "production", JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  expect(loadEnv({ NODE_ENV: "production", JWT_SECRET: secret }).JWT_SECRET).toBe(secret);
});

it("never keeps fewer balls than a returning fan may need", () => {
  expect(loadEnv({}).KEEP_BALLS).toBe(150_000);
  expect(() => loadEnv({ KEEP_BALLS: "100" })).toThrow(/KEEP_BALLS/);
});

it("requires the admin email and password together", () => {
  expect(() => loadEnv({ ADMIN_EMAIL: "a@b.co" })).toThrow(/ADMIN_EMAIL/);
});
