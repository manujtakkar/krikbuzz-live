import type { BallMessage, ChatMessage } from "@krikbuzz/shared";

/** One line of the chat: something a fan wrote, or a big moment that everyone has just seen. */
export type ChatLine =
  | { kind: "message"; key: string; at: number; message: ChatMessage }
  | { kind: "moment"; key: string; at: number; ball: BallMessage };

/** Wickets and sixes stand between the messages, so it is clear what the fans are talking about. */
export function chatLines(chat: ChatMessage[], balls: BallMessage[]): ChatLine[] {
  const moments = balls
    .filter((ball) => ball.wicket !== null || ball.boundary === 6)
    .map((ball): ChatLine => ({ kind: "moment", key: `ball-${ball.seq}`, at: ball.ts, ball }));
  const messages = chat.map((message): ChatLine => {
    const at = Date.parse(message.createdAt);
    return { kind: "message", key: `chat-${message.id}`, at, message };
  });
  // Sorting keeps the order of equals, so a moment comes before the messages about it.
  return [...moments, ...messages].sort((a, b) => a.at - b.at);
}
