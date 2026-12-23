import { randomUUID } from "node:crypto";
import type { BroadcastMessage } from "@krikbuzz/shared";
import type { Redis } from "ioredis";
import type { Logger } from "../logger";
import type { CrowdPart } from "../realtime/crowd";
import type { ReactionsPart } from "../realtime/reactions";

export type BusMessage = BroadcastMessage | CrowdPart | ReactionsPart;
export type BusHandler = (message: BusMessage) => void;

/** Carries messages from the instance that made them to every instance with sockets open. */
export interface EventBus {
  publish(matchId: string, message: BusMessage): Promise<void>;
  subscribe(matchId: string, handler: BusHandler): Promise<void>;
  close(): Promise<void>;
}

/** Single process only. */
export class MemoryBus implements EventBus {
  private readonly handlers = new Map<string, BusHandler[]>();

  async publish(matchId: string, message: BusMessage): Promise<void> {
    for (const handler of this.handlers.get(matchId) ?? []) handler(message);
  }

  async subscribe(matchId: string, handler: BusHandler): Promise<void> {
    this.handlers.set(matchId, [...(this.handlers.get(matchId) ?? []), handler]);
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}

/**
 * One Redis pub/sub channel per match. Pub/sub may drop messages, for example while reconnecting.
 * The hub repairs that by reading missing balls from Postgres, so this class does not need to.
 *
 * Fans on this instance get the message directly, without a trip through Redis. They keep a live
 * feed when Redis is down. The copy that comes back from Redis is recognised by `origin` and skipped.
 */
export class RedisBus implements EventBus {
  private readonly instanceId = randomUUID();
  private readonly handlers = new Map<string, BusHandler[]>();

  constructor(
    private readonly publisher: Redis,
    private readonly subscriber: Redis,
    private readonly log: Logger,
  ) {
    subscriber.on("message", (channel: string, raw: string) => {
      try {
        const { origin, message } = JSON.parse(raw) as { origin: string; message: BusMessage };
        if (origin !== this.instanceId) this.deliver(channel, message);
      } catch (error) {
        this.log.error({ err: error, channel }, "Ignored an unreadable bus message");
      }
    });
  }

  async publish(matchId: string, message: BusMessage): Promise<void> {
    const channel = channelFor(matchId);
    this.deliver(channel, message);
    await this.publisher.publish(channel, JSON.stringify({ origin: this.instanceId, message }));
  }

  private deliver(channel: string, message: BusMessage): void {
    for (const handler of this.handlers.get(channel) ?? []) handler(message);
  }

  async subscribe(matchId: string, handler: BusHandler): Promise<void> {
    const channel = channelFor(matchId);
    this.handlers.set(channel, [...(this.handlers.get(channel) ?? []), handler]);
    await this.subscriber.subscribe(channel);
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}

const channelFor = (matchId: string) => `krikbuzz:match:${matchId}`;
