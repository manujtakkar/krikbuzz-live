import { DEMO_MATCH, type StatusReport } from "@krikbuzz/shared";
import type { FastifyInstance } from "fastify";
import type { GuardLog } from "../ai/guardLog";
import { requestsToday } from "../ai/quota";
import type { Db } from "../db/client";
import type { Env } from "../env";
import type { Hub } from "../realtime/hub";
import { getMatch } from "../services/matches";

/** Live numbers that anyone can check, so our claims do not have to be believed. No secrets here. */
export function statusRoutes(
  app: FastifyInstance,
  { db, hub, guard, env }: { db: Db; hub: Hub; guard: GuardLog; env: Env },
): void {
  app.get("/api/status", async (): Promise<StatusReport> => {
    const hasGroq = Boolean(env.GROQ_API_KEY);
    const [match, live, requests, lines] = await Promise.all([
      getMatch(db, DEMO_MATCH.id),
      hub.report(DEMO_MATCH.id),
      requestsToday(db),
      guard.report(),
    ]);
    return {
      instance: hub.instanceId.slice(0, 8),
      now: Date.now(),
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage.rss() / 1024 / 1024),
      lastBall: { seq: match.lastSeq, agoMs: Date.now() - match.lastBallAt },
      ...live,
      ai: {
        requestsToday: requests,
        dailyLimit: env.AI_DAILY_BUDGET + (hasGroq ? env.GROQ_DAILY_BUDGET : 0),
        reservedForFans: env.AI_RESERVED_PER_DAY + (hasGroq ? env.GROQ_RESERVED_PER_DAY : 0),
        ...lines,
      },
    };
  });
}
