/**
 * Opens many WebSocket clients and checks that every ball reaches every client, once, in order, fast.
 *
 *   npm run loadtest -- --url http://localhost:3000 --clients 50 --seconds 60 [--churn 5] [--match demo]
 *
 * --churn makes that many clients disconnect and reconnect with `since` during the run.
 * --reactions makes every client send that many reactions a second. The server counts 5 at most.
 * --gap is the longest time allowed between two balls, in ms.
 * Exits with code 1 if a ball is lost, duplicated or out of order, if the slowest takes over 1 s, if the
 * match pauses for longer than allowed, or if the totals of the reactions come more than once a second.
 */
import { parseArgs } from "node:util";
import type { ReactionMessage, ServerMessage } from "@krikbuzz/shared";
import WebSocket from "ws";

const LIMIT_MS = 1_000;

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    clients: { type: "string", default: "50" },
    seconds: { type: "string", default: "60" },
    churn: { type: "string", default: "0" },
    reactions: { type: "string", default: "0" },
    match: { type: "string", default: "demo" },
    gap: { type: "string", default: "3000" },
  },
});
const clientCount = Number(values.clients);
const seconds = Number(values.seconds);
const churnCount = Math.min(Number(values.churn), clientCount);
const reactionsPerSecond = Number(values.reactions);
const base = values.url.replace(/\/$/, "").replace(/^http/, "ws");

interface Receipt {
  seq: number;
  /** When this ball arrived, on this machine's clock. */
  at: number;
  /** When the server wrote it, on the server's clock. */
  ts: number;
  /** Balls replayed after a reconnect are late on purpose, so they do not count towards latency. */
  isReplay: boolean;
}

class LoadClient {
  readonly receipts: Receipt[] = [];
  /** How many reactions each total had that this client got. */
  readonly totals: number[] = [];
  reactionsSent = 0;
  startSeq = 0;
  reconnects = 0;
  unexpectedCloses = 0;
  private ws: WebSocket | undefined;
  private isStopping = false;

  /** Resolves when the first `state` message arrives. */
  connect(): Promise<void> {
    const last = this.receipts.at(-1)?.seq ?? this.startSeq;
    const since = this.ws ? `&since=${last}` : "";
    const isReconnect = this.ws !== undefined;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${base}/ws?matchId=${values.match}${since}`);
      this.ws = ws;
      let liveFrom = 0;
      ws.on("message", (data) => {
        const at = Date.now();
        const message = JSON.parse(String(data)) as ServerMessage;
        if (message.type === "state") {
          liveFrom = message.lastSeq + 1;
          if (!isReconnect) this.startSeq = message.lastSeq;
          resolve();
        } else if (message.type === "ball") {
          this.receipts.push({ seq: message.seq, at, ts: message.ts, isReplay: message.seq < liveFrom });
        } else if (message.type === "reactions") {
          this.totals.push(Object.values(message.counts).reduce((sum, count) => sum + count, 0));
        }
      });
      ws.on("error", reject);
      ws.on("close", () => {
        if (this.isStopping || this.ws !== ws) return;
        this.unexpectedCloses += 1;
        setTimeout(() => void this.connect().catch(() => {}), 500);
      });
    });
  }

  react(): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: "reaction", reaction: "fire" } satisfies ReactionMessage));
    this.reactionsSent += 1;
  }

  async churn(offlineMs: number): Promise<void> {
    const old = this.ws!;
    old.removeAllListeners("close");
    old.terminate();
    await sleep(offlineMs);
    this.reconnects += 1;
    await this.connect();
  }

  stop(): void {
    this.isStopping = true;
    this.ws?.terminate();
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)] ?? NaN;
}

function describe(name: string, latencies: number[]): number {
  const sorted = [...latencies].sort((a, b) => a - b);
  const max = sorted.at(-1) ?? NaN;
  const show = (value: number) => `${value} ms`.padStart(9);
  console.log(
    `${name.padEnd(28)} p50 ${show(percentile(sorted, 0.5))}   p95 ${show(percentile(sorted, 0.95))}   max ${show(max)}`,
  );
  return max;
}

console.log(`Connecting ${clientCount} clients to ${base}/ws for ${seconds} s ...`);
const clients = Array.from({ length: clientCount }, () => new LoadClient());
await Promise.all(clients.map((client) => client.connect()));

const churns = clients.slice(0, churnCount).map(async (client, index) => {
  await sleep((seconds * 1000 * (index + 1)) / (churnCount + 2));
  await client.churn(4_000);
});
const taps = clients.map(async (client) => {
  // Everybody taps at their own time.
  await sleep(Math.random() * 1000);
  for (let left = (seconds - 2) * reactionsPerSecond; left > 0; left--) {
    client.react();
    await sleep(1000 / reactionsPerSecond);
  }
});
await sleep(seconds * 1000);
await Promise.all([...churns, ...taps]);

// The last ball every client must have is the newest one seen anywhere; allow a moment for it to land.
const lastSeq = Math.max(...clients.map((client) => client.receipts.at(-1)?.seq ?? 0));
await sleep(LIMIT_MS + 500);
clients.forEach((client) => client.stop());

const firstArrival = new Map<number, number>();
for (const { receipts } of clients) {
  for (const { seq, at } of receipts) firstArrival.set(seq, Math.min(at, firstArrival.get(seq) ?? Infinity));
}

let missing = 0;
let duplicates = 0;
let outOfOrder = 0;
let deliveries = 0;
const afterFirst: number[] = [];
const afterServer: number[] = [];
for (const client of clients) {
  const seen = new Set<number>();
  let previous = 0;
  for (const { seq, at, ts, isReplay } of client.receipts) {
    if (seq > lastSeq) continue;
    if (seen.has(seq)) duplicates += 1;
    else if (seq < previous) outOfOrder += 1;
    seen.add(seq);
    previous = Math.max(previous, seq);
    deliveries += 1;
    if (!isReplay) {
      afterFirst.push(at - firstArrival.get(seq)!);
      afterServer.push(at - ts);
    }
  }
  for (let seq = client.startSeq + 1; seq <= lastSeq; seq++) if (!seen.has(seq)) missing += 1;
}

/** Time from each ball to the next: when the server wrote them, and when the first client got them. */
const written = new Map(clients.flatMap(({ receipts }) => receipts.map(({ seq, ts }) => [seq, ts])));
const longestGap = (times: Map<number, number>) =>
  Math.max(0, ...[...times].map(([seq, at]) => at - (times.get(seq - 1) ?? at)));

const ballCount = firstArrival.size;
console.log(`\nBalls bowled: ${ballCount}   Deliveries: ${deliveries}   Reconnects: ${churnCount}`);
console.log(`Missing: ${missing}   Duplicate: ${duplicates}   Out of order: ${outOfOrder}`);
console.log(`Unexpected disconnects: ${clients.reduce((sum, client) => sum + client.unexpectedCloses, 0)}\n`);
const slowest = describe("After the first client", afterFirst);
const slowestTs = describe("After the server wrote it", afterServer);

const gap = longestGap(written);
console.log(
  `Longest time between two balls: ${gap} ms at the server, ${longestGap(firstArrival)} ms on arrival`,
);

const mostTotals = Math.max(...clients.map((client) => client.totals.length));
if (reactionsPerSecond > 0) {
  const sent = clients.reduce((sum, client) => sum + client.reactionsSent, 0);
  // Every client gets the same totals, so the one that got the most shows what the server has counted.
  const counted = Math.max(...clients.map(({ totals }) => totals.reduce((sum, count) => sum + count, 0)));
  console.log(
    `Reactions: ${sent} sent, ${counted} counted, at most ${mostTotals} messages to each client in ${seconds} s`,
  );
}

// Server time is only comparable when both clocks are the same machine's.
const isLocal = /\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(base);
if (!isLocal) console.log("(The second line includes any difference between the two clocks.)");
const tooSlow = slowest > LIMIT_MS || (isLocal && slowestTs > LIMIT_MS);
const isPaused = gap > Number(values.gap);
const isNoisy = mostTotals > seconds + 2;
const failed = ballCount === 0 || missing + duplicates + outOfOrder > 0 || tooSlow || isPaused || isNoisy;
console.log(failed ? "\nFAIL" : "\nPASS: every ball reached every client within 1 s");
process.exit(failed ? 1 : 0);
