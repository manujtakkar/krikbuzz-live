/**
 * Reads all that `since=0` gives with many clients at once, over HTTP and over WebSockets, and
 * checks that each of them gets every stored ball once and in order. Run `npm run loadtest` at the same
 * time to see that live balls still arrive on time.
 *
 *   npm run historytest -- --url http://localhost:3000 --clients 10 [--match demo]
 */
import { parseArgs } from "node:util";
import WebSocket from "ws";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    clients: { type: "string", default: "10" },
    match: { type: "string", default: "demo" },
  },
});
const url = values.url.replace(/\/$/, "");
const clientCount = Number(values.clients);

/** Counts balls as they arrive, without keeping them. */
class Reader {
  balls = 0;
  first = 0;
  last = 0;
  /** Balls that did not follow the one before. */
  wrong = 0;
  seconds = 0;

  add(seq: number): void {
    if (this.balls > 0 && seq !== this.last + 1) this.wrong += 1;
    if (this.balls === 0) this.first = seq;
    this.balls += 1;
    this.last = seq;
  }
}

const SEQ = /"type":"ball","seq":(\d+)/g;

async function readHttp(reader: Reader): Promise<void> {
  const response = await fetch(`${url}/api/matches/${values.match}/balls?since=0`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const decoder = new TextDecoder();
  let rest = "";
  for await (const bytes of response.body!) {
    // A ball can be cut in two between chunks, so the last piece waits for the next one.
    const text = rest + decoder.decode(bytes, { stream: true });
    const cut = Math.max(0, text.lastIndexOf('{"type":"ball"'));
    for (const [, seq] of text.slice(0, cut).matchAll(SEQ)) reader.add(Number(seq));
    rest = text.slice(cut);
  }
  if (!rest.endsWith("]}")) throw new Error("The answer was cut off");
  for (const [, seq] of rest.matchAll(SEQ)) reader.add(Number(seq));
}

function readSocket(reader: Reader, upTo: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url.replace(/^http/, "ws")}/ws?matchId=${values.match}&since=0`);
    socket.on("message", (data) => {
      const seq = /^\{"type":"ball","seq":(\d+)/.exec(String(data))?.[1];
      if (!seq) return;
      reader.add(Number(seq));
      if (reader.last < upTo) return;
      socket.removeAllListeners("close");
      socket.terminate();
      resolve();
    });
    socket.on("error", reject);
    socket.on("close", (code) => reject(new Error(`Closed with ${code} after ball ${reader.last}`)));
  });
}

async function getJson<T>(path: string): Promise<T> {
  return (await (await fetch(url + path)).json()) as T;
}

const lastSeq = async () =>
  (await getJson<{ match: { lastSeq: number } }>(`/api/matches/${values.match}`)).match.lastSeq;
const memory = async () => (await getJson<{ memoryMb: number }>("/api/status")).memoryMb;

const upTo = await lastSeq();
let highest = await memory();
console.log(`${upTo} balls bowled so far. The server uses ${highest} MB.`);
const watch = setInterval(async () => (highest = Math.max(highest, await memory().catch(() => 0))), 500);

const start = Date.now();
const kinds = { HTTP: readHttp, WebSocket: (reader: Reader) => readSocket(reader, upTo) };
let failed = false;
await Promise.all(
  Object.entries(kinds).map(async ([kind, read]) => {
    const readers = Array.from({ length: clientCount }, () => new Reader());
    const results = await Promise.allSettled(
      readers.map(async (reader) => {
        await read(reader);
        reader.seconds = (Date.now() - start) / 1_000;
      }),
    );
    for (const result of results) if (result.status === "rejected") console.log(`${kind}: ${result.reason}`);
    const complete = readers.filter(
      ({ balls, first, last, wrong }) => wrong === 0 && last >= upTo && balls === last - first + 1,
    );
    if (complete.length < clientCount) failed = true;
    const firsts = new Set(readers.map(({ first }) => first));
    const slowest = Math.max(...readers.map(({ seconds }) => seconds));
    console.log(
      `${kind.padEnd(9)} ${complete.length} of ${clientCount} clients got every ball from ${[...firsts].join(", ")} to at least ${upTo}, once and in order. The last one was done after ${slowest.toFixed(1)} s.`,
    );
  }),
);
clearInterval(watch);
console.log(`The server used ${highest} MB at most.`);
console.log(failed ? "\nFAIL" : "\nPASS: every client got the same balls, in order");
process.exit(failed ? 1 : 0);
