import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";

/** Decides which instance runs the ball timer. */
export interface Lease {
  /** Takes the lease or renews it. Resolves to true while this instance holds it. */
  hold(): Promise<boolean>;
  release(): Promise<void>;
}

/** Without Redis there is one instance, and it always holds the lease. */
export class LocalLease implements Lease {
  async hold(): Promise<boolean> {
    return true;
  }
  async release(): Promise<void> {}
}

const HOLD_SCRIPT = `
local owner = redis.call("GET", KEYS[1])
if owner and owner ~= ARGV[1] then return 0 end
redis.call("SET", KEYS[1], ARGV[1], "PX", ARGV[2])
return 1`;

const RELEASE_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end
return 0`;

/** A key that expires unless its owner keeps renewing it. If the owner dies, another takes over. */
export class RedisLease implements Lease {
  private readonly ownerId = randomUUID();

  constructor(
    private readonly redis: Redis,
    private readonly key = "krikbuzz:runner",
    private readonly ttlMs = 3_000,
  ) {}

  async hold(): Promise<boolean> {
    return (await this.redis.eval(HOLD_SCRIPT, 1, this.key, this.ownerId, this.ttlMs)) === 1;
  }

  async release(): Promise<void> {
    await this.redis.eval(RELEASE_SCRIPT, 1, this.key, this.ownerId);
  }
}
