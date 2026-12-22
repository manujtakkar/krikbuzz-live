import { Redis } from "ioredis";
import type { Logger } from "../logger";

/** Reconnects for ever, but fails single commands quickly so no request hangs while Redis is down. */
export function connectRedis(url: string, log: Logger): Redis {
  const redis = new Redis(url, {
    maxRetriesPerRequest: 1,
    commandTimeout: 2_000,
    // Railway's private network is IPv6 only; 0 accepts both.
    family: 0,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
  });
  redis.on("error", (error) => log.warn({ err: error.message }, "Redis connection problem"));
  return redis;
}
