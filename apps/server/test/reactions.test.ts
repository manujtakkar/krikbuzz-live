import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactionsMessage, ServerMessage } from "@krikbuzz/shared";
import { Reactions, type ReactionsPart } from "../src/realtime/reactions";
import { range, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

const part = (counts: ReactionsPart["counts"]): ReactionsPart => ({
  type: "reactions_part",
  matchId: "demo",
  counts,
});

describe("adding up", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("sends one total for all instances, at most once a second", () => {
    const told: { at: number; message: ReactionsMessage }[] = [];
    const start = Date.now();
    const reactions = new Reactions("demo", (message) => told.push({ at: Date.now() - start, message }));
    // Two instances report ten times a second between them, for three seconds.
    for (const step of range(0, 29)) {
      reactions.merge(part(step % 2 ? { fire: 2 } : { fire: 1, clap: 1 }));
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(5_000);
    told.slice(1).forEach(({ at }, index) => expect(at - told[index]!.at).toBeGreaterThanOrEqual(1_000));
    expect(told.length).toBe(4);
    const sum = (reaction: "fire" | "clap") =>
      told.reduce((total, { message }) => total + (message.counts[reaction] ?? 0), 0);
    expect([sum("fire"), sum("clap")]).toEqual([45, 15]);
    for (const { message } of told) expect(message).not.toHaveProperty("seq");
  });

  it("tells the other instances only when somebody here reacted, and forgets it then", () => {
    const reactions = new Reactions("demo", () => {});
    expect(reactions.takePart()).toBeNull();
    reactions.add("heartbreak");
    reactions.add("heartbreak");
    expect(reactions.takePart()).toEqual(part({ heartbreak: 2 }));
    expect(reactions.takePart()).toBeNull();
  });
});

/** A connection whose speed the test decides. */
class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  readonly messages: ServerMessage[] = [];
  /** Set while the network does not take anything. */
  waiting: (() => void)[] | null = null;

  send(json: string, done?: () => void): void {
    this.messages.push(JSON.parse(json) as ServerMessage);
    if (this.waiting && done) this.waiting.push(done);
    else done?.();
  }
  close(): void {
    this.readyState = 3;
    this.emit("close");
  }
  terminate = this.close.bind(this);
  ping(): void {}
  count = (type: ServerMessage["type"]) => this.messages.filter((each) => each.type === type).length;
}

describe("over real sockets", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startTestApp({ hub: { crowdMs: 50 } });
  });
  afterAll(() => app.close());
  const react = (socket: TestSocket, reaction = "fire") =>
    socket.ws.send(JSON.stringify({ type: "reaction", reaction }));
  const total = (socket: TestSocket, reaction: "fire" | "clap" = "fire") =>
    socket.ofType("reactions").reduce((sum, { counts }) => sum + (counts[reaction] ?? 0), 0);

  it("shows every fan what the others feel, without an account and without a seq", async () => {
    const matchId = await app.newMatch();
    const fans = await Promise.all(range(1, 3).map(() => TestSocket.open(app, matchId)));
    const elsewhere = await TestSocket.open(app, await app.newMatch());
    react(fans[0]!);
    react(fans[1]!);
    react(fans[1]!, "clap");
    for (const fan of fans) {
      await waitFor(() => total(fan) === 2 && total(fan, "clap") === 1);
      for (const message of fan.ofType("reactions")) {
        expect(message).toEqual({ type: "reactions", matchId, counts: expect.any(Object) });
      }
    }
    // They are never stored, so somebody who comes later does not hear of them.
    const late = await TestSocket.open(app, matchId, 0);
    await sleep(150);
    expect([total(late), total(elsewhere)]).toEqual([0, 0]);
    [...fans, late, elsewhere].forEach((socket) => socket.close());
  });

  it("counts at most five a second from one fan, next to the cards that they wave", async () => {
    const matchId = await app.newMatch();
    const [fan, friend] = [await TestSocket.open(app, matchId), await TestSocket.open(app, matchId)];
    for (const _ of range(1, 30)) react(fan);
    fan.ws.send('{"type":"wave","placard":"6"}');
    react(friend);
    await waitFor(() => total(friend) === 6);
    await waitFor(() => friend.ofType("crowd").some((message) => message.waves["6"] === 1));
    await sleep(1_000);
    expect(total(friend)).toBe(6);
    react(fan);
    await waitFor(() => total(friend) === 7);
    fan.close();
    friend.close();
  });

  it("ignores a flood of nonsense, and the balls go on", async () => {
    const matchId = await app.newMatch();
    const [flooder, friend] = [await TestSocket.open(app, matchId), await TestSocket.open(app, matchId)];
    for (const n of range(1, 2_000)) flooder.ws.send(`{"type":"reactions","counts":{"fire":${n}}}`);
    react(flooder);
    await app.bowlMany(matchId, 3);
    await friend.waitForSeq(3);
    await sleep(150);
    expect(friend.seqs).toEqual([1, 2, 3]);
    expect(total(friend)).toBe(0);
    flooder.close();
    friend.close();
  });

  it("skips fans on a slow connection and fans who still catch up, but never a ball", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 2);
    const [slow, behind] = [new FakeSocket(), new FakeSocket()];
    const friend = await TestSocket.open(app, matchId);
    await app.hub.connect(slow as unknown as WebSocket, matchId, "2");
    slow.bufferedAmount = 40_000;
    behind.waiting = [];
    const catchingUp = app.hub.connect(behind as unknown as WebSocket, matchId, "0");
    await waitFor(() => behind.waiting!.length > 0);

    react(friend);
    await waitFor(() => total(friend) === 1);
    await app.bowlBall(matchId);
    await friend.waitForSeq(3);
    expect([slow.count("reactions"), slow.count("ball")]).toEqual([0, 1]);

    // The one who was behind gets the balls, and no old reactions.
    const release = behind.waiting;
    behind.waiting = null;
    release.forEach((done) => done());
    await catchingUp;
    expect([behind.count("reactions"), behind.count("ball")]).toEqual([0, 3]);
    react(friend, "clap");
    await waitFor(() => behind.count("reactions") === 1);
    expect(slow.count("reactions")).toBe(0);
    slow.close();
    behind.close();
    friend.close();
  });
});
