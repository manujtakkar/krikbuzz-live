import { desc, eq } from "drizzle-orm";
import type { ChatMessage, User } from "@krikbuzz/shared";
import type { Llm } from "../ai/llm";
import { moderate } from "../ai/moderation";
import type { Db } from "../db/client";
import { chatMessages, users } from "../db/schema";
import { HttpError, rateLimited } from "../errors";
import type { RateLimiter } from "../infra/rateLimiter";
import type { Logger } from "../logger";

const CHAT_LIMIT = { max: 5, windowMs: 10_000 };

export interface ChatDeps {
  db: Db;
  limiter: RateLimiter;
  llm: Llm;
  log: Logger;
  publish(message: ChatMessage): Promise<void>;
}

/** Rate limit → moderation → store → broadcast. A blocked message goes no further. */
export async function postChatMessage(
  { db, limiter, llm, log, publish }: ChatDeps,
  user: User,
  matchId: string,
  text: string,
): Promise<ChatMessage> {
  const limit = await limiter.hit(`chat:${user.id}`, CHAT_LIMIT);
  if (!limit.allowed) throw rateLimited("You are sending messages too fast.", limit.retryAfterMs);

  const verdict = await moderate(text, llm, log);
  if (!verdict.allowed) {
    log.info({ userId: user.id, reason: verdict.reason, source: verdict.source }, "Blocked a chat message");
    throw new HttpError(422, "message_blocked", "This message breaks the chat rules, so it was not sent.");
  }

  const [row] = await db.insert(chatMessages).values({ matchId, userId: user.id, text }).returning();
  const message = toChatMessage(row!, user.name);
  await publish(message);
  return message;
}

/** The newest messages, oldest first. */
export async function getChatHistory(db: Db, matchId: string, limit: number): Promise<ChatMessage[]> {
  const rows = await db
    .select({ message: chatMessages, name: users.name })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(eq(chatMessages.matchId, matchId))
    .orderBy(desc(chatMessages.id))
    .limit(limit);
  return rows.reverse().map(({ message, name }) => toChatMessage(message, name));
}

function toChatMessage(row: typeof chatMessages.$inferSelect, name: string): ChatMessage {
  return {
    type: "chat",
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    name,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}
