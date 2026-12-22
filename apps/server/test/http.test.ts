import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { describeError } from "../src/logger";
import { request, startTestApp, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

describe("unreadable input", () => {
  const signup = { email: "nul@example.com", password: "password-1", name: "A\u0000B" };

  it.each([
    ["a badly encoded address", "GET", "/api/matches/%E0%A4%A/balls", undefined],
    ["a NUL character in the match id", "GET", "/api/matches/%00/balls", undefined],
    ["a NUL character in the body", "POST", "/api/auth/signup", signup],
  ])("answers %s with 400 and the usual error body", async (_name, method, path, body) => {
    const response = await request(app, method, path, { body });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: { code: "invalid_request", message: expect.any(String) } });
  });
});

it("can be called from another website, but only with a token that the site was given", async () => {
  const response = await fetch(`${app.url}/api/matches`, {
    headers: { origin: "https://elsewhere.example" },
  });
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  // Without this header a browser never sends cookies or saved logins along.
  expect(response.headers.get("access-control-allow-credentials")).toBeNull();
});

it("never logs query parameters, because they can hold a password hash", async () => {
  const row = { email: "leak@example.com", name: "A\u0000B", passwordHash: "$argon2id$secret-hash" };
  const error: unknown = await app.database.db
    .insert(users)
    .values(row)
    .then(
      () => null,
      (reason: unknown) => reason,
    );
  expect(String(error)).toContain("secret-hash"); // Drizzle's own message does include it.
  const logged = JSON.stringify(describeError(error));
  expect(logged).toContain("22021");
  expect(logged).not.toContain("secret-hash");
  expect(logged).not.toContain("leak@example.com");
});
