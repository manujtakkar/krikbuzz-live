import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BusMessage } from "../src/infra/bus";
import { getBallsAfter, replayFrom } from "../src/services/matches";
import { range, sleep, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp({ hub: { pingMs: 200, sweepMs: 50, quietMs: () => 300 } });
});
afterAll(() => app.close());

/** Runs `action` while the bus hands messages to `filter`, which decides what gets through. */
async function withBus(
  filter: (message: BusMessage, send: (message: BusMessage) => Promise<void>) => Promise<void>,
  action: () => Promise<void>,
): Promise<void> {
  const original = app.bus.publish.bind(app.bus);
  app.bus.publish = (matchId, message) => filter(message, (allowed) => original(matchId, allowed));
  try {
    await action();
  } finally {
    app.bus.publish = original;
  }
}

describe("connecting", () => {
  it("sends state first, then only live balls when since is missing", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 3);
    const socket = await TestSocket.open(app, matchId);
    expect(socket.messages[0]).toMatchObject({ type: "state", matchId, lastSeq: 3, round: 1 });
    expect(socket.messages[0]).not.toHaveProperty("seq");
    await app.bowlMany(matchId, 2);
    await socket.waitForSeq(5);
    expect(socket.seqs).toEqual([4, 5]);
    expect(socket.balls[0]).toMatchObject({ type: "ball", seq: 4, over: 1, ts: expect.any(Number) });
    socket.close();
  });

  it("sends every stored ball for since=0, also those of earlier matches", async () => {
    const matchId = await app.newMatch();
    let last = await app.bowlBall(matchId);
    while (last.round < 3) last = await app.bowlBall(matchId);
    const socket = await TestSocket.open(app, matchId, 0);
    await socket.waitForSeq(last.seq);
    expect(socket.seqs).toEqual(range(1, last.seq));
    socket.close();
  });

  it("gives a client that was away for hours this match and the one before, whole", async () => {
    const matchId = await app.newMatch();
    let last = await app.bowlBall(matchId);
    while (last.round < 4) last = await app.bowlBall(matchId);
    const match = { id: matchId, round: last.round, lastSeq: last.seq };
    // Within reach, a client gets exactly what it missed.
    expect(await replayFrom(app.database.db, match, last.seq - 50, 50)).toBe(last.seq - 50);
    expect(await replayFrom(app.database.db, match, 0)).toBe(0);
    for (const since of [0, 7]) {
      const [first] = await getBallsAfter(
        app.database.db,
        matchId,
        await replayFrom(app.database.db, match, since, 50),
      );
      expect(first).toMatchObject({ round: 3, innings: 1, over: 1, ballInOver: 1 });
    }
  });

  it("treats a since from the future as live only", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 2);
    const socket = await TestSocket.open(app, matchId, 5000);
    await app.bowlBall(matchId);
    await socket.waitForSeq(3);
    expect(socket.seqs).toEqual([3]);
    socket.close();
  });

  it.each(["abc", "-1", "1.5", "99999999999"])("refuses since=%s with a reason", async (since) => {
    const socket = await TestSocket.open(app, "demo", since);
    expect(socket.messages).toEqual([{ type: "error", code: "invalid_since", message: expect.any(String) }]);
    await waitFor(() => socket.closeCode !== null);
    expect(socket.closeCode).toBe(4400);
  });

  it("refuses an unknown match with a reason", async () => {
    const socket = await TestSocket.open(app, "nope");
    expect(socket.messages[0]).toMatchObject({ type: "error", code: "match_not_found" });
    await waitFor(() => socket.closeCode !== null);
    expect(socket.closeCode).toBe(4404);
  });
});

it("turns new fans away when it is full, and keeps serving the ones it has", async () => {
  const small = await startTestApp({ env: { MAX_SOCKETS: "2" } });
  const [first, second] = [await TestSocket.open(small, "demo"), await TestSocket.open(small, "demo")];
  const refused = await TestSocket.open(small, "demo");
  expect(refused.messages).toMatchObject([{ type: "error", code: "unavailable" }]);
  await waitFor(() => refused.closeCode !== null);
  expect(refused.closeCode).toBe(1013); // "Try again later"
  await small.bowlBall("demo");
  await Promise.all([first.waitForSeq(1), second.waitForSeq(1)]);

  second.close();
  await waitFor(() => small.hub.connectionCount === 1);
  const next = await TestSocket.open(small, "demo", 0);
  await next.waitForSeq(1);
  await small.close();
});

describe("reconnecting", () => {
  it("replays each missed ball once, in order, before live balls", async () => {
    const matchId = await app.newMatch();
    const first = await TestSocket.open(app, matchId);
    await app.bowlMany(matchId, 5);
    await first.waitForSeq(5);
    first.close();

    await app.bowlMany(matchId, 7);
    const second = await TestSocket.open(app, matchId, first.seqs.at(-1));
    await app.bowlMany(matchId, 3);
    await second.waitForSeq(15);
    expect(second.seqs).toEqual(range(6, 15));
    second.close();
  });

  it("stays complete and in order while balls are bowled during the replay", async () => {
    const matchId = await app.newMatch();
    await app.bowlMany(matchId, 300);
    let isBowling = true;
    const bowling = (async () => {
      while (isBowling) {
        await app.bowlBall(matchId);
        // PGlite never leaves the microtask queue, so give sockets and timers a turn.
        await sleep(1);
      }
    })();
    const starts = [0, 1, 50, 199, 200, 201, 250, 299, 300];
    const sockets = await Promise.all(
      [...starts, ...starts, ...starts].map(async (since, index) => {
        await sleep(index * 5);
        return { since, socket: await TestSocket.open(app, matchId, since) };
      }),
    );
    await sleep(200);
    isBowling = false;
    await bowling;
    const last = (await app.bowlBall(matchId)).seq;
    for (const { since, socket } of sockets) {
      await socket.waitForSeq(last);
      expect(socket.seqs).toEqual(range(since + 1, last));
      socket.close();
    }
  });

  it("reads balls older than the ring buffer from the database", async () => {
    const matchId = await app.newMatch();
    // Opening a socket creates the room, so its ring then has to drop old balls.
    const watcher = await TestSocket.open(app, matchId);
    await app.bowlMany(matchId, 1_150);
    const late = await TestSocket.open(app, matchId, 1);
    await Promise.all([late.waitForSeq(1_150), watcher.waitForSeq(1_150)]);
    expect(late.seqs).toEqual(range(2, 1_150));
    expect(watcher.seqs).toEqual(range(1, 1_150));
    late.close();
    watcher.close();
  }, 40_000);
});

describe("an unreliable bus", () => {
  it("fills a dropped ball from the database before sending the next one", async () => {
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await withBus(
      async (message, send) => {
        if (message.type === "ball" && (message.seq === 2 || message.seq === 3)) return;
        await send(message);
      },
      async () => {
        await app.bowlMany(matchId, 4);
      },
    );
    await socket.waitForSeq(4);
    expect(socket.seqs).toEqual([1, 2, 3, 4]);
    socket.close();
  });

  it("repairs reordered and duplicated balls", async () => {
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    const held: BusMessage[] = [];
    const balls: BusMessage[] = [];
    await withBus(
      async (message) => void held.push(message),
      async () => {
        balls.push(...(await app.bowlMany(matchId, 4)));
      },
    );
    for (const index of [1, 0, 3, 3, 2]) await app.bus.publish(matchId, balls[index]!);
    await socket.waitForSeq(4);
    await sleep(50);
    expect(socket.seqs).toEqual([1, 2, 3, 4]);
    socket.close();
  });

  it("finds the newest ball even if nothing follows it", async () => {
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await withBus(
      async () => {},
      async () => {
        await app.bowlBall(matchId);
      },
    );
    await socket.waitForSeq(1);
    expect(socket.seqs).toEqual([1]);
    socket.close();
  });

  it("does not wait for the quiet time again on every ball while the bus is down", async () => {
    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await withBus(
      async () => {},
      async () => {
        await app.bowlBall(matchId);
        await socket.waitForSeq(1);
        for (const seq of [2, 3, 4]) {
          const bowledAt = Date.now();
          await app.bowlBall(matchId);
          await socket.waitForSeq(seq);
          expect(Date.now() - bowledAt).toBeLessThan(250); // The sweep runs every 50 ms.
        }
      },
    );
    socket.close();
  });
});

describe("hostile clients", () => {
  /** Sends raw bytes, so the request can be one that no WebSocket library would make. */
  function sendRaw(text: string, thenReset = false): Promise<string> {
    return new Promise((resolve) => {
      let reply = "";
      const socket = net.connect(Number(new URL(app.url).port), "localhost", () => {
        socket.write(text);
        if (thenReset) socket.resetAndDestroy();
      });
      socket.on("data", (data) => (reply += String(data)));
      socket.on("error", () => {});
      socket.on("close", () => resolve(reply));
    });
  }
  const upgrade = (target: string) =>
    `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
    "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n";

  it("survives malformed addresses and connections that reset during the upgrade", async () => {
    expect(await sendRaw(upgrade("//"))).toContain("404");
    expect(await sendRaw(upgrade("/nowhere"))).toContain("404");
    for (const target of ["//", "/nowhere", "/ws?matchId=demo"]) await sendRaw(upgrade(target), true);

    const matchId = await app.newMatch();
    const socket = await TestSocket.open(app, matchId);
    await app.bowlBall(matchId);
    await socket.waitForSeq(1);
    socket.close();
  });

  it("closes a socket that sends too much, and keeps serving the others", async () => {
    const matchId = await app.newMatch();
    const healthy = await TestSocket.open(app, matchId);
    const noisy = new WebSocket(`${app.url.replace("http", "ws")}/ws?matchId=${matchId}`);
    noisy.addEventListener("open", () => noisy.send("x".repeat(5_000)));
    await new Promise((resolve) => noisy.addEventListener("close", resolve));
    await app.bowlBall(matchId);
    await healthy.waitForSeq(1);
    healthy.close();
  });
});

describe("unhealthy sockets", () => {
  it("drops a socket that stops answering pings", async () => {
    const matchId = await app.newMatch();
    const dead = await TestSocket.open(app, matchId, undefined, { autoPong: false });
    const healthy = await TestSocket.open(app, matchId);
    await waitFor(() => dead.closeCode !== null);
    expect(healthy.closeCode).toBeNull();
    healthy.close();
  });

  it("drops a socket that cannot keep up, without slowing the others", async () => {
    // Sockets from earlier tests may still be closing, so start from a known count.
    await waitFor(() => app.hub.connectionCount === 0);
    const matchId = await app.newMatch();
    const slow = await TestSocket.open(app, matchId);
    const healthy = await TestSocket.open(app, matchId);
    expect(app.hub.connectionCount).toBe(2);
    slow.ws.pause();
    const text = "x".repeat(200_000);
    for (let index = 0; index < 60; index++) {
      await app.bus.publish(matchId, {
        type: "commentary",
        matchId,
        ballSeq: 0,
        text,
        source: "template",
        textHi: "",
        sourceHi: "template",
      });
      // Pace the messages to the healthy reader; only the paused one falls behind.
      await waitFor(() => healthy.ofType("commentary").length === index + 1);
    }
    await app.bowlBall(matchId);
    await healthy.waitForSeq(1);
    // The server drops it. (A paused client may not notice until later.)
    await waitFor(() => app.hub.connectionCount === 1);
    expect(healthy.closeCode).toBeNull();
    slow.close();
    healthy.close();
  });
});
