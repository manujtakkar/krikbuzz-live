import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../http";
import { getChatHistory, postChatMessage, type ChatDeps } from "../services/chat";
import { requireMatch } from "../services/matches";
import { userOf, type Guards } from "./auth";
import type { MatchParams } from "./matches";

const chatBody = z.object({
  text: z.string().trim().min(1, "cannot be empty").max(300, "must be at most 300 characters"),
});
const historyQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

export function chatRoutes(app: FastifyInstance, deps: ChatDeps, guards: Guards): void {
  app.post<MatchParams>(
    "/api/matches/:id/chat",
    { onRequest: guards.requireUser },
    async (request, reply) => {
      await requireMatch(deps.db, request.params.id);
      const { text } = parse(chatBody, request.body);
      const message = await postChatMessage(deps, userOf(request), request.params.id, text);
      return reply.code(201).send({ message });
    },
  );

  app.get<MatchParams>("/api/matches/:id/chat", async (request) => {
    await requireMatch(deps.db, request.params.id);
    const { limit } = parse(historyQuery, request.query);
    return { messages: await getChatHistory(deps.db, request.params.id, limit) };
  });
}
