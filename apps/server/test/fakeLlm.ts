import type { Llm, LlmRequest } from "../src/ai/llm";

type Reply = string | object | Error;

/** A scripted model. Tests never call a real one. */
export class FakeLlm implements Llm {
  readonly requests: LlmRequest[] = [];
  available = true;

  constructor(public reply: (request: LlmRequest) => Reply | Promise<Reply>) {}

  isAvailable(): boolean {
    return this.available;
  }

  async complete(request: LlmRequest): Promise<string> {
    this.requests.push(request);
    const reply = await this.reply(request);
    if (reply instanceof Error) throw reply;
    return typeof reply === "string" ? reply : JSON.stringify(reply);
  }

  count(purpose: LlmRequest["purpose"]): number {
    return this.requests.filter((request) => request.purpose === purpose).length;
  }
}

/** Writes one line for each ball in a commentary request. */
export function linesFor(request: LlmRequest, write: (ball: { batter: string; bowler: string }) => string) {
  const balls = JSON.parse(request.user) as { i: number; batter: string; bowler: string }[];
  return { lines: balls.map((ball) => ({ i: ball.i, text: write(ball) })) };
}
