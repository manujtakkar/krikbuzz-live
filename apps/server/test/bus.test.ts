import { EventEmitter } from "node:events";
import type { ChatMessage } from "@krikbuzz/shared";
import type { Redis } from "ioredis";
import { expect, it } from "vitest";
import { RedisBus } from "../src/infra/bus";

const log = { info() {}, warn() {}, error() {} };
const chat = { type: "chat", text: "Shot!" } as ChatMessage;

/** A stand-in for Redis pub/sub: `publish` reaches every subscriber, including the sender. */
function fakeRedis() {
  const subscribers: EventEmitter[] = [];
  const publisher = {
    async publish(channel: string, raw: string) {
      for (const subscriber of subscribers) subscriber.emit("message", channel, raw);
    },
  };
  const connect = () => {
    const subscriber = Object.assign(new EventEmitter(), { subscribe: async () => {} });
    subscribers.push(subscriber);
    return new RedisBus(publisher as unknown as Redis, subscriber as unknown as Redis, log);
  };
  return { publisher, connect };
}

it("delivers once on the sending instance and once on the others", async () => {
  const redis = fakeRedis();
  const [one, two] = [redis.connect(), redis.connect()];
  const received: string[] = [];
  await one.subscribe("demo", () => received.push("one"));
  await two.subscribe("demo", () => received.push("two"));
  await one.publish("demo", chat);
  expect(received).toEqual(["one", "two"]);
});

it("still reaches fans on the same instance when Redis does not answer", async () => {
  const redis = fakeRedis();
  redis.publisher.publish = () => new Promise(() => {});
  const bus = redis.connect();
  const received: unknown[] = [];
  await bus.subscribe("demo", (message) => received.push(message));
  void bus.publish("demo", chat);
  expect(received).toEqual([chat]);
});
