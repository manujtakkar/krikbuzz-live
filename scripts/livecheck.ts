/**
 * Goes through the rules of the app as a new fan would, against a running server.
 *
 *   npm run livecheck -- --url http://localhost:3000 [--match demo]
 *
 * It signs up two fans and costs at most one AI request: the chat messages differ only in small numbers,
 * so they share one verdict. Takes about 30 seconds. Exits with code 1 if anything is not as it should be.
 */
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { OVERS_PER_INNINGS, type MatchState } from "@krikbuzz/shared";
import WebSocket from "ws";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    match: { type: "string", default: "demo" },
  },
});
const base = values.url.replace(/\/$/, "");
const match = `/api/matches/${values.match}`;

let failures = 0;
function report(name: string, isRight: boolean, detail: string): void {
  if (!isRight) failures++;
  console.log(`${isRight ? "PASS" : "FAIL"}  ${name.padEnd(34)} ${detail}`);
}

interface Reply {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function call(method: string, path: string, body?: unknown, token?: string): Promise<Reply> {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

/** A browser that collects what it receives. */
class Viewer {
  readonly balls: number[] = [];
  readonly chat: string[] = [];
  private readonly ws: WebSocket;
  readonly opened: Promise<void>;

  constructor(since?: number) {
    const query = since === undefined ? "" : `&since=${since}`;
    this.ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?matchId=${values.match}${query}`);
    this.ws.on("message", (data) => {
      const message = JSON.parse(String(data)) as { type: string; seq: number; text: string };
      if (message.type === "ball") this.balls.push(message.seq);
      if (message.type === "chat") this.chat.push(message.text);
    });
    this.opened = new Promise((resolve, reject) => this.ws.on("open", resolve).on("error", reject));
  }
  close(): void {
    this.ws.terminate();
  }
}

async function newFan(name: string) {
  const login = { email: `livecheck-${randomUUID()}@example.com`, password: randomUUID() };
  return { login, signup: await call("POST", "/api/auth/signup", { ...login, name, role: "admin" }) };
}

async function checkAccounts(): Promise<string> {
  const { login, signup } = await newFan("Live Check");
  report(
    "signup",
    signup.status === 201 && signup.body.user.role === "fan",
    `${signup.status}, role ${signup.body.user?.role} although "admin" was sent`,
  );
  const right = await call("POST", "/api/auth/login", login);
  report("login", right.status === 200, `${right.status}`);
  const wrong = await call("POST", "/api/auth/login", { ...login, password: "not the password" });
  report("login with a wrong password", wrong.status === 401, `${wrong.status}`);
  const token = right.body.token as string;
  const simulate = await call("POST", `${match}/simulate`, {}, token);
  report("a fan calls simulate", simulate.status === 403, `${simulate.status} ${simulate.body.error?.code}`);
  return token;
}

async function checkPredictions(token: string): Promise<void> {
  const { state } = (await call("GET", match)).body.snapshot as { state: MatchState };
  // Three overs ahead, so it is still open whatever happens now.
  const now = state.innings.at(-1)!.overs.at(-1)?.over ?? 1;
  const isNear = now + 3 <= OVERS_PER_INNINGS;
  const over = isNear ? now + 3 : OVERS_PER_INNINGS;
  const prediction = { innings: isNear ? state.currentInnings : 2, over, bucket: "6-10" };
  const send = (body: object) => call("POST", `${match}/predictions`, body, token);
  const first = await send(prediction);
  report("prediction", first.status === 201, `${first.status}, innings ${prediction.innings} over ${over}`);
  const again = await send({ ...prediction, bucket: "0-5" });
  report("second one for the same over", again.status === 409, `${again.status} ${again.body.error?.code}`);
  const late = await send({ ...prediction, innings: 1, over: 1 });
  report("one for an over that has begun", late.status === 409, `${late.status} ${late.body.error?.code}`);
}

async function checkChat(token: string): Promise<void> {
  const viewer = new Viewer();
  await viewer.opened;
  const { signup } = await newFan("Live Check 2");
  const rude = await call("POST", `${match}/chat`, { text: "tu chutiya hai" }, signup.body.token as string);
  const texts = [45, 44, 42, 41, 37, 36].map((runs, index) => `Need ${runs} off ${28 - index}`);
  const statuses: number[] = [];
  for (const text of texts) {
    statuses.push((await call("POST", `${match}/chat`, { text }, token)).status);
  }
  await sleep(1_000);
  report("sixth message in 10 seconds", statuses.join() === "201,201,201,201,201,429", statuses.join(", "));
  const arrived = texts.filter((text) => viewer.chat.includes(text)).length;
  report("messages reach other fans", arrived === 5, `${arrived} of 5`);
  const wasSeen = viewer.chat.includes("tu chutiya hai");
  report(
    "abusive message",
    rude.status === 422 && !wasSeen,
    `${rude.status} ${rude.body.error?.code}, ${wasSeen ? "but it was sent out" : "nobody saw it"}`,
  );
  viewer.close();
}

/** One client stays. Another drops out for 12 seconds and comes back with its last `seq`. */
async function checkReplay(): Promise<void> {
  const [witness, before] = [new Viewer(), new Viewer()];
  await Promise.all([witness.opened, before.opened]);
  while (before.balls.length < 2) await sleep(100);
  const last = before.balls.at(-1)!;
  before.close();
  await sleep(12_000);
  const missed = witness.balls.filter((seq) => seq > last).length;
  const after = new Viewer(last);
  await after.opened;
  await sleep(5_000);
  after.close();
  witness.close();
  const expected = witness.balls.filter((seq) => seq > last && seq <= after.balls.at(-1)!);
  report(
    "reconnect with the last seq",
    missed > 0 && after.balls.join() === expected.join(),
    `left at ${last}, missed ${missed} balls, then got ${after.balls[0]} to ${after.balls.at(-1)}: ` +
      `${after.balls.length} balls, ${new Set(after.balls).size} different, ${expected.length} expected`,
  );
}

async function checkRules(): Promise<void> {
  const token = await checkAccounts();
  await checkPredictions(token);
  await checkChat(token);
}
await Promise.all([checkRules(), checkReplay()]);
console.log(failures === 0 ? "\nEverything is as it should be." : `\n${failures} checks failed.`);
process.exit(failures === 0 ? 0 : 1);
