import type { ServerMessage } from "@krikbuzz/shared";
import { feedUrl } from "../lib/api";

export interface Arrival {
  seq: number;
  /** When the server wrote the ball, on the server's clock. */
  writtenAt: number;
  /** When it arrived here, on this device's clock. */
  arrivedAt: number;
}

/** Generous, because a browser opens one WebSocket to a server at a time. On a slow network, fifty queue for 20 s. */
const TIME_LIMIT_MS = 60_000;

/** One more connection to the match, used only for a test. */
export class TestFan {
  readonly balls: Arrival[] = [];
  /** When the connection opened, on this device's clock. */
  openedAt = 0;
  /** The newest ball when this fan connected. Everything up to it is a replay. Null until connected. */
  caughtUpAt: number | null = null;
  private readonly socket: WebSocket;
  private readonly waiting = new Set<() => void>();
  private hasFailed = false;

  /** `onNews` is called when this fan gets in, and then for every ball. */
  constructor(since: number, onNews?: () => void) {
    this.socket = new WebSocket(feedUrl(since));
    this.socket.onopen = () => {
      this.openedAt = Date.now();
    };
    this.socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === "state") this.caughtUpAt = message.lastSeq;
      if (message.type === "ball") {
        this.balls.push({ seq: message.seq, writtenAt: message.ts, arrivedAt: Date.now() });
      }
      if (message.type === "state" || message.type === "ball") onNews?.();
      this.wake();
    };
    this.socket.onclose = () => {
      this.hasFailed = true;
      this.wake();
    };
  }

  /** Waits until the condition is true. Fails when the connection closes or time runs out. */
  until(condition: () => boolean): Promise<void> {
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
      const timer = setTimeout(() => finish(new Error("The server took too long to answer.")), TIME_LIMIT_MS);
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
