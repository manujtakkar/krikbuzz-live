import { setImmediate as nextTurn } from "node:timers/promises";
import type { BallMessage } from "@krikbuzz/shared";

/** One ball as JSON, so that it is turned into text once and not once for each fan. */
export interface BallFrame {
  seq: number;
  json: string;
}

export const toFrame = (ball: BallMessage): BallFrame => ({ seq: ball.seq, json: JSON.stringify(ball) });

/** Chunks end at round numbers: ball 200, 400 and so on. */
const CHUNK = 200;
/** Chunks kept for the next one who asks, about 7 MB. */
const MAX_REMEMBERED = 20;
/** Commentary is added to a ball after it is stored. After this long, a ball does not change any more. */
const SETTLED_AFTER_MS = 10 * 60_000;

/**
 * Reads old balls for everybody who asks. Many fans may want all of a long history at once, and that must
 * not hold up the next ball. So chunks are read one at a time, and those who are at the same place share
 * them.
 */
export class BallHistory {
  private readonly remembered = new Map<string, BallFrame[]>();
  private lastRead: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly read: (matchId: string, since: number, limit: number) => Promise<BallMessage[]>,
  ) {}

  /** The next balls after `since`, oldest first, at most one chunk. Empty when there are no more. */
  after(matchId: string, since: number): Promise<BallFrame[]> {
    const chunk = this.lastRead.then(() => this.readChunk(matchId, since));
    // Timers and sockets get a turn after each chunk. PGlite never gives them one, and then no ball is bowled.
    this.lastRead = chunk.catch(() => {}).then(() => nextTurn());
    return chunk;
  }

  private async readChunk(matchId: string, since: number): Promise<BallFrame[]> {
    const key = `${matchId}:${since}`;
    const known = this.remembered.get(key);
    if (known) return known;
    // Up to the next round number. From there on, everyone asks for the same chunks.
    const limit = CHUNK - (since % CHUNK);
    const balls = await this.read(matchId, since, limit);
    const frames = balls.map(toFrame);
    if (balls.length === limit && balls.at(-1)!.ts < Date.now() - SETTLED_AFTER_MS) {
      this.remembered.set(key, frames);
      const [oldest] = this.remembered.keys();
      if (this.remembered.size > MAX_REMEMBERED) this.remembered.delete(oldest!);
    }
    return frames;
  }
}
