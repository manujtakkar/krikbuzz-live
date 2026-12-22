import WebSocket, { type ClientOptions } from "ws";
import type { BallMessage, ServerMessage } from "@krikbuzz/shared";
import { waitFor, type TestApp } from "./helpers";

/** A plain WebSocket client that records everything it receives. */
export class TestSocket {
  readonly messages: ServerMessage[] = [];
  closeCode: number | null = null;

  private constructor(readonly ws: WebSocket) {
    ws.on("message", (data) => this.messages.push(JSON.parse(String(data)) as ServerMessage));
    ws.on("close", (code) => (this.closeCode = code));
    ws.on("error", () => {});
  }

  /** Connects and waits for the first message, which is `state` unless the server refuses. */
  static async open(
    app: TestApp,
    matchId: string,
    since?: number | string,
    options?: ClientOptions,
  ): Promise<TestSocket> {
    const query = new URLSearchParams({ matchId, ...(since === undefined ? {} : { since: String(since) }) });
    const socket = new TestSocket(new WebSocket(`${app.url.replace("http", "ws")}/ws?${query}`, options));
    await waitFor(() => socket.messages.length > 0);
    return socket;
  }

  ofType<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.messages.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }

  get balls(): BallMessage[] {
    return this.ofType("ball");
  }

  get seqs(): number[] {
    return this.balls.map((ball) => ball.seq);
  }

  waitForSeq(seq: number): Promise<void> {
    return waitFor(() => (this.seqs.at(-1) ?? 0) >= seq);
  }

  close(): void {
    this.ws.terminate();
  }
}
