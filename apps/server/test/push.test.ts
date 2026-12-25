import { afterAll, beforeAll, expect, it } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { pushSubscriptions } from "../src/db/schema";
import { createPushSender, type PushTarget } from "../src/services/push";
import { request, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

let app: TestApp;
const sent: { endpoint: string; payload: { title: string; body: string; path: string } }[] = [];
let respond: (target: PushTarget) => Promise<void> = async () => {};
const vapid = generateVAPIDKeys();

beforeAll(async () => {
  app = await startTestApp({
    env: {
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: "mailto:a@example.com",
    },
    pushSender: async (target, payload) => {
      sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
      await respond(target);
    },
  });
});
afterAll(() => app.close());

const subscription = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: "BPublicKey_-", auth: "secret_-" },
});
const subscribe = (matchId: string, body: unknown) =>
  request(app, "POST", `/api/matches/${matchId}/push`, { body });

it("offers the public key, and nothing when no keys are set", async () => {
  expect((await request(app, "GET", "/api/push/config")).body).toEqual({ publicKey: vapid.publicKey });
  const without = await startTestApp();
  expect((await request(without, "GET", "/api/push/config")).body).toEqual({ publicKey: null });
  await without.close();
});

it("alerts subscribers about wickets only, and removes expired subscriptions", async () => {
  const matchId = await app.newMatch();
  for (const name of ["ok", "expired"])
    expect((await subscribe(matchId, subscription(name))).status).toBe(201);
  respond = async ({ endpoint }) => {
    if (endpoint.endsWith("expired")) throw Object.assign(new Error("gone"), { statusCode: 410 });
  };
  await app.bowlBall(matchId, { outcome: "6" });
  await app.bowlBall(matchId, { outcome: "bowled" });
  await waitFor(() => sent.length === 2);
  expect(sent[0]!.payload).toEqual({
    title: "Wicket! Jake Fraser-McGurk is out",
    body: "Simulated match: Australia 6/1 in 0.2 overs",
    matchId,
    path: `/m/${matchId}`,
  });
  await waitFor(async () => (await app.database.db.select().from(pushSubscriptions)).length === 1);

  expect(
    (
      await request(app, "DELETE", `/api/matches/${matchId}/push`, {
        body: { endpoint: subscription("ok").endpoint },
      })
    ).status,
  ).toBe(200);
  await app.bowlBall(matchId, { outcome: "bowled" });
  await sleep(100);
  expect(sent).toHaveLength(2);
});

it("keeps the alerts of two matches apart, and says that a real match is a replay", async () => {
  respond = async () => {};
  const real = "ind-pak-2022";
  const { endpoint } = subscription("both");
  for (const matchId of ["demo", real]) await subscribe(matchId, subscription("both"));
  const alerts = () => sent.filter((each) => each.endpoint === endpoint).map(({ payload }) => payload);

  // Babar Azam was out on the first ball of the second over.
  await app.bowlMany(real, 8);
  await waitFor(() => alerts().length === 1);
  expect(alerts()[0]).toMatchObject({
    title: "Wicket! Babar Azam is out",
    body: "Replay: Pakistan 1/1 in 1.1 overs",
    path: "/m/ind-pak-2022",
  });

  await request(app, "DELETE", `/api/matches/${real}/push`, { body: { endpoint } });
  await app.bowlBall("demo", { outcome: "bowled" });
  await waitFor(() => alerts().length === 2);
  expect(alerts()[1]).toMatchObject({ matchId: "demo", path: "/" });
});

it("does not delay the ball when the push service hangs", async () => {
  const matchId = await app.newMatch();
  await subscribe(matchId, subscription("slow"));
  respond = async () => {
    await sleep(3_000);
  };
  const socket = await TestSocket.open(app, matchId);
  const startedAt = Date.now();
  await app.bowlBall(matchId, { outcome: "bowled" });
  await app.bowlBall(matchId);
  await socket.waitForSeq(2);
  expect(Date.now() - startedAt).toBeLessThan(500);
  socket.close();
});

it.each([
  "http://fcm.googleapis.com/x",
  "https://localhost/x",
  "https://169.254.169.254/latest",
  "https://fcm.googleapis.com.evil.example/x",
  "https://fcm.googleapis.com:8443/x",
  "nonsense",
])("refuses the endpoint %s", async (endpoint) => {
  expect((await subscribe("demo", { ...subscription("x"), endpoint })).status).toBe(400);
});

it("encrypts and signs a real message, up to the network call", async () => {
  const browserKeys = createECDH("prime256v1");
  const { send } = createPushSender(app.env);
  const target = {
    // Nothing listens here, so the only acceptable failure is a refused connection.
    endpoint: "https://127.0.0.1:1/push",
    keys: {
      p256dh: browserKeys.generateKeys().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
  await expect(send(target, "{}")).rejects.toThrow(/ECONNREFUSED/);
});
