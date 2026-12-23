import { describe, expect, it } from "vitest";
import type { BallMessage } from "@krikbuzz/shared";
import { BallHistory } from "../src/services/history";
import { range, sleep } from "./helpers";

const YESTERDAY = Date.now() - 24 * 60 * 60_000;

/** A long match in memory that notes how it is read. */
function storedMatch({ from = 1, to = 1_000, ts = YESTERDAY } = {}) {
  const log = { reads: 0, atOnce: 0, mostAtOnce: 0 };
  const history = new BallHistory(async (_matchId, since, limit) => {
    log.reads += 1;
    log.mostAtOnce = Math.max(log.mostAtOnce, ++log.atOnce);
    await sleep(1);
    log.atOnce -= 1;
    const first = Math.max(from, since + 1);
    return range(first, Math.min(to, first + limit - 1)).map((seq) => ({ seq, ts }) as BallMessage);
  });
  const readAll = async (since: number) => {
    const seqs: number[] = [];
    for (;;) {
      const chunk = await history.after("demo", seqs.at(-1) ?? since);
      if (chunk.length === 0) return seqs;
      expect(chunk.length).toBeLessThanOrEqual(200);
      seqs.push(...chunk.map((ball) => ball.seq));
    }
  };
  return { log, readAll };
}

describe("reading old balls", () => {
  it("gives every reader every ball once, and reads each chunk only once for all of them", async () => {
    const { log, readAll } = storedMatch();
    const all = await Promise.all(range(1, 10).map(() => readAll(0)));
    for (const seqs of all) expect(seqs).toEqual(range(1, 1_000));
    // Five full chunks, and then each reader looks whether there is more.
    expect(log.reads).toBe(5 + 10);
    expect(log.mostAtOnce).toBe(1);
  });

  it("brings readers who start anywhere to the same chunks", async () => {
    const { log, readAll } = storedMatch();
    const starts = [3, 150, 199, 200, 201];
    const all = await Promise.all(starts.map(readAll));
    all.forEach((seqs, index) => expect(seqs).toEqual(range(starts[index]! + 1, 1_000)));
    // A first chunk for each start, then 401 to 1,000 for all (and 201 to 400 once), then the end.
    expect(log.reads).toBeLessThanOrEqual(5 + 4 + 5);
  });

  it("starts at the oldest ball that is left", async () => {
    expect(await storedMatch({ from: 731 }).readAll(2)).toEqual(range(731, 1_000));
  });

  it("reads new balls again, because their commentary may still change", async () => {
    const { log, readAll } = storedMatch({ to: 200, ts: Date.now() });
    await readAll(0);
    await readAll(0);
    expect(log.reads).toBe(4);
  });

  it("lets timers run between two chunks, even if the database never does", async () => {
    let isDue = false;
    // Like PGlite, this answers without ever going back to the event loop.
    const history = new BallHistory(async (_matchId, since) => [
      { seq: since + 1, ts: YESTERDAY } as BallMessage,
    ]);
    setTimeout(() => (isDue = true), 5);
    const startedAt = performance.now();
    let seq = 0;
    while (!isDue && performance.now() - startedAt < 1_000) seq = (await history.after("demo", seq))[0]!.seq;
    expect(isDue).toBe(true);
  });

  it("goes on after a failed read", async () => {
    let isDown = true;
    const history = new BallHistory(async () => {
      if (isDown) throw new Error("database blip");
      return [];
    });
    await expect(history.after("demo", 0)).rejects.toThrow("blip");
    isDown = false;
    expect(await history.after("demo", 0)).toEqual([]);
  });
});
