import { and, desc, eq, gt } from "drizzle-orm";
import type { ChatMessage, ChatRemovedMessage, User } from "@krikbuzz/shared";
import type { Moderator, Verdict } from "../ai/moderation";
import type { Db } from "../db/client";
import { chatMessages, users } from "../db/schema";
import { HttpError, rateLimited } from "../errors";
import type { RateLimiter } from "../infra/rateLimiter";
import type { Logger } from "../logger";

export const CHAT_LIMIT = { max: 5, windowMs: 10_000 };

export interface ChatDeps {
  db: Db;
  limiter: RateLimiter;
  moderator: Moderator;
  log: Logger;
  publish(message: ChatMessage | ChatRemovedMessage): Promise<void>;
}

/** Rate limit → moderation → store → broadcast. A blocked message goes no further. */
export async function postChatMessage(
  deps: ChatDeps,
  user: User,
  matchId: string,
  text: string,
): Promise<ChatMessage> {
  const { db, limiter, moderator, log, publish } = deps;
  const limit = await limiter.hit(`chat:${user.id}`, CHAT_LIMIT);
  if (!limit.allowed) throw rateLimited("You are sending messages too fast.", limit.retryAfterMs);

  const { verdict, late } = await moderator.check(text);
  if (!verdict.allowed) {
    log.info({ userId: user.id, reason: verdict.reason, source: verdict.source }, "Blocked a chat message");
    throw new HttpError(422, "message_blocked", "This message breaks the chat rules, so it was not sent.");
  }

  const [row] = await db.insert(chatMessages).values({ matchId, userId: user.id, text }).returning();
  const message = toChatMessage(row!, user.name);
  await publish(message);
  if (late) {
    removeIfBlocked(deps, message, late).catch((error: unknown) =>
      log.error({ err: error, id: message.id }, "Could not remove a chat message"),
    );
  }
  return message;
}

/** The AI was slow, so the message is already out. If the AI objects after all, take it down. */
async function removeIfBlocked(deps: ChatDeps, message: ChatMessage, late: Promise<Verdict>): Promise<void> {
  const verdict = await late;
  if (verdict.allowed) return;
  await deps.db.delete(chatMessages).where(eq(chatMessages.id, message.id));
  await deps.publish({ type: "chat_removed", matchId: message.matchId, id: message.id });
  deps.log.info({ userId: message.userId, reason: verdict.reason }, "Removed a chat message");
}

/** The match starts again every few minutes, so older talk is about a match nobody can see any more. */
const HISTORY_MS = 2 * 60 * 60 * 1_000;

/** The newest messages of the last two hours, oldest first. */
export async function getChatHistory(db: Db, matchId: string, limit: number): Promise<ChatMessage[]> {
  const rows = await db
    .select({ message: chatMessages, name: users.name })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(
      and(eq(chatMessages.matchId, matchId), gt(chatMessages.createdAt, new Date(Date.now() - HISTORY_MS))),
    )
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
