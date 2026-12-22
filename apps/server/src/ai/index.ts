import type { Db } from "../db/client";
import type { Env } from "../env";
import type { RateLimiter } from "../infra/rateLimiter";
import type { Logger } from "../logger";
import { ProviderChain } from "./chain";
import { noLlm, type Llm } from "./llm";
import { GeminiProvider, GroqProvider } from "./providers";
import { AiQuota } from "./quota";

/** Gemini first, then Groq, for whichever keys are set. */
export function createProviders(env: Env): (GeminiProvider | GroqProvider)[] {
  return [
    ...(env.GEMINI_API_KEY ? [new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL)] : []),
    ...(env.GROQ_API_KEY ? [new GroqProvider(env.GROQ_API_KEY, env.GROQ_MODEL)] : []),
  ];
}

export function createQuota(env: Env, db: Db, limiter: RateLimiter): AiQuota {
  return new AiQuota(db, limiter, {
    perMinute: env.AI_PER_MINUTE,
    perDay: env.AI_DAILY_BUDGET,
    reservedPerDay: env.AI_RESERVED_PER_DAY,
  });
}

export function createLlm(env: Env, db: Db, limiter: RateLimiter, log: Logger): Llm {
  const providers = createProviders(env);
  if (providers.length === 0) {
    log.info({}, "No AI key is set: using templates, the local chat filter and the keyword router");
    return noLlm;
  }
  return new ProviderChain(providers, createQuota(env, db, limiter), log);
}
