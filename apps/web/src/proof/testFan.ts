import type { ServerMessage } from "@krikbuzz/shared";
import { feedUrl } from "../lib/api";

export interface Arrival {
  seq: number;
  /** When the server wrote the ball, on the server's clock. */
  writtenAt: number;
  /** When it arrived here, on this device's clock. */
  arrivedAt: number;
}

/** One more connection to the match, used only for a test. */
export class TestFan {
  readonly balls: Arrival[] = [];
  /** The newest ball when this fan connected. Everything up to it is a replay. Null until connected. */
  caughtUpAt: number | null = null;
  private readonly socket: WebSocket;
  private readonly waiting = new Set<() => void>();
  private hasFailed = false;

  constructor(since: number, onBall?: (ball: Arrival) => void) {
    this.socket = new WebSocket(feedUrl(since));
    this.socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === "state") this.caughtUpAt = message.lastSeq;
      if (message.type === "ball") {
        const ball = { seq: message.seq, writtenAt: message.ts, arrivedAt: Date.now() };
        this.balls.push(ball);
        onBall?.(ball);
      }
      this.wake();
    };
    this.socket.onclose = () => {
      this.hasFailed = true;
      this.wake();
    };
  }

  /** Waits until the condition is true. Fails when the connection closes or time runs out. */
  until(condition: () => boolean, timeoutMs = 15_000): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        this.waiting.delete(look);
        if (error) reject(error);
        else resolve();
      };
      const look = () => {
        if (condition()) finish();
        else if (this.hasFailed)
          finish(new Error("The connection closed. Check your network and try again."));
      };
      const timer = setTimeout(() => finish(new Error("The server took too long to answer.")), timeoutMs);
      this.waiting.add(look);
      look();
    });
  }

  close(): void {
    this.socket.onclose = null;
    this.socket.close();
  }

  private wake(): void {
    for (const look of [...this.waiting]) look();
  }
}
