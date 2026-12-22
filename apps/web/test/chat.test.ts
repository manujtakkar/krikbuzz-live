import { expect, it } from "vitest";
import type { ChatMessage } from "@krikbuzz/shared";
import { chatLines } from "../src/lib/chatLines";
import { script } from "./script";

// One ball a second, starting at second 1.
const balls = script(80).balls.map((ball) => ({ ...ball, ts: ball.seq * 1_000 }));
const big = balls.filter((ball) => ball.wicket !== null || ball.boundary === 6);

const message = (id: number, at: number): ChatMessage => ({
  type: "chat",
  matchId: "demo",
  id,
  userId: "fan",
  name: "Asha",
  text: "Shot!",
  createdAt: new Date(at).toISOString(),
});

it("puts every wicket and six between the messages, in the order they happened", () => {
  expect(big.some((ball) => ball.wicket) && big.some((ball) => ball.boundary === 6)).toBe(true);
  const [first, second] = big;
  const lines = chatLines([message(1, first!.ts - 1), message(2, second!.ts + 1)], balls);
  expect(lines.slice(0, 4).map((line) => line.key)).toEqual([
    "chat-1",
    `ball-${first!.seq}`,
    `ball-${second!.seq}`,
    "chat-2",
  ]);
  expect(lines.flatMap((line) => (line.kind === "moment" ? [line.ball.seq] : []))).toEqual(
    big.map((ball) => ball.seq),
  );
});

it("shows the moment before a message that was sent in the same millisecond", () => {
  const lines = chatLines([message(1, big[0]!.ts)], balls.slice(0, big[0]!.seq));
  expect(lines.map((line) => line.kind)).toEqual(["moment", "message"]);
});
