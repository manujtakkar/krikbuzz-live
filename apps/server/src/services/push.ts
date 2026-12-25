import { and, eq } from "drizzle-orm";
import { sendNotification } from "web-push";
import { findMatch, getTeam, pathOf, type BallMessage } from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { pushSubscriptions } from "../db/schema";
import type { Env } from "../env";
import type { Logger } from "../logger";

const SENDS_AT_ONCE = 20;

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
/** Sends one notification. Rejects with a `statusCode` when the push service refuses. */
export type PushSender = (target: PushTarget, payload: string) => Promise<unknown>;

/**
 * The push services that browsers use. The server sends requests to these addresses, so accepting
 * any URL from the public would let someone point it at a private network.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9.-]+\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/,
];

export function isPushEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.port === "" && PUSH_HOSTS.some((host) => host.test(url.hostname));
}

export class PushService {
  constructor(
    private readonly db: Db,
    private readonly log: Logger,
    /** Null when no VAPID keys are set. The web app then hides the feature. */
    readonly publicKey: string | null,
    private readonly send: PushSender,
  ) {}

  async subscribe(matchId: string, target: PushTarget): Promise<void> {
    const row = { endpoint: target.endpoint, matchId, ...target.keys };
    await this.db
      .insert(pushSubscriptions)
      .values(row)
      .onConflictDoUpdate({ target: [pushSubscriptions.matchId, pushSubscriptions.endpoint], set: row });
  }

  async unsubscribe(matchId: string, endpoint: string): Promise<void> {
    await this.db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.matchId, matchId), eq(pushSubscriptions.endpoint, endpoint)));
  }

  /** Called after the ball is out, and never awaited by the ball path. */
  async notifyWicket(ball: BallMessage): Promise<void> {
    if (!ball.wicket || !this.publicKey) return;
    const { matchId, score } = ball;
    const team = getTeam(ball.battingTeamId).name;
    const payload = JSON.stringify({
      title: `Wicket! ${ball.playerOut} is out`,
      // Both kinds of match have real players. Nobody should take this for news.
      body: `${findMatch(matchId)?.record ? "Replay" : "Simulated match"}: ${team} ${score.runs}/${score.wickets} in ${score.overs} overs`,
      matchId,
      path: pathOf(matchId),
    });
    const rows = await this.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.matchId, matchId));
    for (let start = 0; start < rows.length; start += SENDS_AT_ONCE) {
      await Promise.all(rows.slice(start, start + SENDS_AT_ONCE).map((row) => this.sendOne(row, payload)));
    }
  }

  private async sendOne(row: typeof pushSubscriptions.$inferSelect, payload: string): Promise<void> {
    try {
      await this.send({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // The browser has dropped this subscription, so it will never work again.
      if (status === 404 || status === 410) {
        await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, row.endpoint));
      } else this.log.warn({ status }, "A push notification was not delivered");
    }
  }
}

export function createPushSender(env: Env): { publicKey: string | null; send: PushSender } {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  if (!publicKey || !privateKey || !subject) return { publicKey: null, send: async () => {} };
  return {
    publicKey,
    // A wicket alert is useless after a minute, so do not let it wait for a phone that is off.
    send: (target, payload) =>
      sendNotification(target, payload, {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 60,
        timeout: 5_000,
      }),
  };
}
