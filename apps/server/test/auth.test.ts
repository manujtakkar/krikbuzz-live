import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { eq } from "drizzle-orm";
import { users } from "../src/db/schema";
import { adminToken, newFan, range, request, startTestApp, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

const signup = (body: unknown) => request(app, "POST", "/api/auth/signup", { body });
const login = (body: unknown) => request(app, "POST", "/api/auth/login", { body });
const valid = { email: "ravi@example.com", password: "correct-horse", name: "Ravi" };

describe("guests", () => {
  const guest = (body?: unknown) => request(app, "POST", "/api/auth/guest", { body });

  it("need nothing to predict, chat and ask, and are fans, not admins", async () => {
    const { status, body } = await guest();
    expect(status).toBe(201);
    expect(body.user).toMatchObject({ name: expect.stringMatching(/^[A-Z][A-Za-z ]+ \d{3}$/), role: "fan" });
    const { token } = body;
    const matchId = await app.newMatch();
    const post = (path: string, data: unknown) =>
      request(app, "POST", `/api/matches/${matchId}/${path}`, { token, body: data });
    expect((await post("predictions", { innings: 1, over: 2, bucket: "6-10" })).status).toBe(201);
    expect((await post("chat", { text: "What a match" })).status).toBe(201);
    expect((await post("ask", { question: "What is the score?" })).status).toBe(200);
    expect((await post("simulate", {})).status).toBe(403);
  });

  it("choose their name, unless it is rude, too long or empty", async () => {
    const { token } = (await guest({ name: "Asha" })).body;
    const rename = (name: unknown) => request(app, "PATCH", "/api/me", { token, body: { name } });
    expect((await rename(" Asha K ")).body.user.name).toBe("Asha K");
    for (const name of ["", "A".repeat(21), 5]) expect((await rename(name)).status).toBe(400);
    expect((await rename("asshole")).body.error?.code).toBe("name_blocked");
    expect((await request(app, "GET", "/api/me", { token })).body.user.name).toBe("Asha K");
    expect((await request(app, "PATCH", "/api/me", { body: { name: "Nobody" } })).status).toBe(401);
  });
});

describe("signup", () => {
  it("creates a fan and returns a working token", async () => {
    const { status, body } = await signup({ ...valid, email: " Ravi@Example.com " });
    expect(status).toBe(201);
    expect(body).toEqual({
      token: expect.any(String),
      user: { id: expect.any(String), email: "ravi@example.com", name: "Ravi", role: "fan" },
    });
    const me = await request(app, "GET", "/api/me", { token: body.token });
    expect(me.body.user).toEqual(body.user);
  });

  it("ignores a role in the body", async () => {
    const { status, body } = await signup({ ...valid, email: "sneaky@example.com", role: "admin" });
    expect(status).toBe(201);
    expect(body.user.role).toBe("fan");
    const simulate = await request(app, "POST", "/api/matches/demo/simulate", { token: body.token });
    expect(simulate.status).toBe(403);
  });

  it("accepts whatever a browser's email field accepts, a six-character password and a long name", async () => {
    for (const email of ["judge_1+test@localhost", "a@b.c", "fan.50@load.test"]) {
      const { status } = await signup({ email, password: "abc123", name: "A".repeat(80) });
      expect(status).toBe(201);
    }
  });

  it("rejects a duplicate email in any letter case", async () => {
    const { status, body } = await signup({ ...valid, email: "RAVI@example.com" });
    expect(status).toBe(409);
    expect(body.error.code).toBe("email_taken");
  });

  it.each([
    ["no body", undefined],
    ["bad email", { ...valid, email: "nope" }],
    ["short password", { ...valid, email: "x@example.com", password: "short" }],
    ["blank name", { ...valid, email: "x@example.com", name: "  " }],
    ["wrong type", { ...valid, email: 5 }],
  ])("rejects %s", async (_name, body) => {
    const response = await signup(body);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({ code: "invalid_input", message: expect.any(String) });
  });

  it("stores an argon2id hash and never returns it", async () => {
    const [row] = await app.database.db.select().from(users).where(eq(users.email, valid.email));
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(await login(valid))).not.toContain("argon2");
  });

  it("allows 60 signups from one address", async () => {
    const fans = await Promise.all(range(1, 60).map(() => newFan(app)));
    expect(new Set(fans.map((fan) => fan.id)).size).toBe(60);
  });
});

describe("login", () => {
  it("gives the same error for a wrong email and a wrong password", async () => {
    const wrongPassword = await login({ ...valid, password: "wrong-password" });
    const wrongEmail = await login({ ...valid, email: "nobody@example.com" });
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(wrongEmail.body).toEqual(wrongPassword.body);
  });

  it("returns 200 and a token", async () => {
    const { status, body } = await login(valid);
    expect(status).toBe(200);
    expect(body).toMatchObject({ token: expect.any(String), user: { email: valid.email } });
  });

  it("limits failed logins for one account, even in parallel, without affecting others", async () => {
    const { email } = (await signup({ ...valid, email: "target@example.com" })).body.user;
    const attempts = await Promise.all(range(1, 15).map(() => login({ email, password: "guess-guess" })));
    expect(attempts.filter(({ status }) => status === 401)).toHaveLength(10);
    const limited = attempts.filter(({ status }) => status === 429);
    expect(limited).toHaveLength(5);
    expect(Number(limited[0]!.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await login(valid)).status).toBe(200);
  });

  it("does not count successful logins", async () => {
    for (let index = 0; index < 12; index++) expect((await login(valid)).status).toBe(200);
  });
});

describe("the client address", () => {
  const attempt = async (server: TestApp, ip: string) =>
    (
      await fetch(`${server.url}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": ip },
        body: JSON.stringify({ email: "someone@example.com", password: "guess-guess" }),
      })
    ).status;

  it("comes from X-Real-IP only behind a trusted proxy", async () => {
    // Without a proxy the header is ignored, so changing it does not avoid the limit.
    for (const n of range(1, 10)) expect(await attempt(app, `10.0.0.${n}`)).toBe(401);
    expect(await attempt(app, "10.0.0.99")).toBe(429);

    const proxied = await startTestApp({ env: { TRUST_PROXY: "true" } });
    for (const _ of range(1, 10)) expect(await attempt(proxied, "10.0.1.1")).toBe(401);
    expect(await attempt(proxied, "10.0.1.1")).toBe(429);
    expect(await attempt(proxied, "10.0.1.2")).toBe(401);
    await proxied.close();
  });
});

describe("tokens", () => {
  const me = (token?: string) => request(app, "GET", "/api/me", { token });

  it("rejects missing, malformed, forged and expired tokens", async () => {
    const { id } = await newFan(app);
    const sign = (secret: string, expires: string) =>
      new SignJWT()
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(id)
        .setExpirationTime(expires)
        .sign(new TextEncoder().encode(secret));
    expect((await me()).status).toBe(401);
    expect((await me("garbage")).status).toBe(401);
    expect((await me(await sign("some-other-secret-some-other-secret", "1h"))).status).toBe(401);
    expect((await me(await sign(app.env.JWT_SECRET, "-1h"))).status).toBe(401);
    expect((await me(await sign(app.env.JWT_SECRET, "1h"))).status).toBe(200);
  });

  it("reads the role from the database on every request", async () => {
    const { token, id } = await newFan(app);
    const simulate = () => request(app, "POST", "/api/matches/demo/simulate", { token });
    expect((await simulate()).status).toBe(403);
    await app.database.db.update(users).set({ role: "admin" }).where(eq(users.id, id));
    expect((await simulate()).status).toBe(200);
  });
});

describe("simulate", () => {
  it("lets only an admin bowl", async () => {
    const matchId = await app.newMatch();
    const path = `/api/matches/${matchId}/simulate`;
    const fan = await newFan(app);
    const token = await adminToken(app);
    expect((await request(app, "POST", path)).status).toBe(401);
    expect((await request(app, "POST", path, { token: fan.token })).status).toBe(403);

    const one = await request(app, "POST", path, { token });
    expect(one.status).toBe(200);
    expect(one.body.balls).toHaveLength(1);
    const sixes = await request(app, "POST", path, { token, body: { count: 3, outcome: "6" } });
    expect(sixes.body.balls.map((ball: { seq: number; runs: number }) => [ball.seq, ball.runs])).toEqual([
      [2, 6],
      [3, 6],
      [4, 6],
    ]);
  });

  it("accepts an empty body that is labelled as JSON", async () => {
    const response = await fetch(`${app.url}/api/matches/demo/simulate`, {
      method: "POST",
      headers: { authorization: `Bearer ${await adminToken(app)}`, "content-type": "application/json" },
    });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { balls: unknown[] }).balls).toHaveLength(1);
  });

  it("rejects bad input and unknown matches", async () => {
    const token = await adminToken(app);
    for (const body of [{ count: 0 }, { count: 7 }, { outcome: "banana" }]) {
      expect((await request(app, "POST", "/api/matches/demo/simulate", { token, body })).status).toBe(400);
    }
    expect((await request(app, "POST", "/api/matches/nope/simulate", { token })).status).toBe(404);
  });
});
