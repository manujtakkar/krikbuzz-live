import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { Logger } from "../logger";

export interface RateLimit {
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** How long until the next attempt can succeed. 0 when allowed. */
  retryAfterMs: number;
}

/** Sliding window: at most `max` hits in any period of `windowMs`. Refused hits are not counted. */
export interface RateLimiter {
  hit(key: string, limit: RateLimit): Promise<RateLimitResult>;
  /** Forgets all hits for a key, for example after a successful login. */
  reset(key: string): Promise<void>;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, { times: number[]; expiresAt: number }>();

  async hit(key: string, { max, windowMs }: RateLimit): Promise<RateLimitResult> {
    const now = Date.now();
    if (this.hits.size > 10_000) this.removeExpired(now);
    const times = (this.hits.get(key)?.times ?? []).filter((time) => time > now - windowMs);
    if (times.length >= max) return { allowed: false, retryAfterMs: times[0]! + windowMs - now };
    times.push(now);
    this.hits.set(key, { times, expiresAt: now + windowMs });
    return { allowed: true, retryAfterMs: 0 };
  }

  async reset(key: string): Promise<void> {
    this.hits.delete(key);
  }

  private removeExpired(now: number): void {
    for (const [key, { expiresAt }] of this.hits) if (expiresAt <= now) this.hits.delete(key);
  }
}

/** One Lua script, so checking and counting cannot be split by another request. */
const HIT_SCRIPT = `
local time = redis.call("TIME")
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local window = tonumber(ARGV[2])
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", now - window)
if redis.call("ZCARD", KEYS[1]) >= tonumber(ARGV[1]) then
  local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
  return tonumber(oldest[2]) + window - now
end
redis.call("ZADD", KEYS[1], now, ARGV[3])
redis.call("PEXPIRE", KEYS[1], window)
return 0`;

export class RedisRateLimiter implements RateLimiter {
  /** Used while Redis is down: limits are then per instance, which is better than none. */
  private readonly fallback = new MemoryRateLimiter();

  constructor(
    private readonly redis: Redis,
    private readonly log: Logger,
  ) {}

  async hit(key: string, limit: RateLimit): Promise<RateLimitResult> {
    try {
      const wait = Number(
        await this.redis.eval(HIT_SCRIPT, 1, redisKey(key), limit.max, limit.windowMs, randomUUID()),
      );
      return { allowed: wait === 0, retryAfterMs: wait };
    } catch (error) {
      this.log.warn({ err: error }, "Rate limiter is using memory because Redis failed");
      return this.fallback.hit(key, limit);
    }
  }

  async reset(key: string): Promise<void> {
    await this.fallback.reset(key);
    await this.redis.del(redisKey(key)).catch(() => {});
  }
}

const redisKey = (key: string) => `krikbuzz:limit:${key}`;
