import type { Db } from "../db/client";
import type { Env } from "../env";
import type { RateLimiter } from "../infra/rateLimiter";
import type { Logger } from "../logger";
import { ProviderChain } from "./chain";
import { noLlm, type Llm } from "./llm";
import { GeminiProvider, GroqProvider } from "./providers";
import { AiQuota } from "./quota";

/** Gemini first, then Groq, for whichever keys are set. Each has limits of its own, as their free plans do. */
export function createProviders(env: Env, db: Db, limiter: RateLimiter) {
  const providers: { provider: GeminiProvider | GroqProvider; quota: AiQuota }[] = [];
  if (env.GEMINI_API_KEY) {
    const limits = {
      perMinute: env.AI_PER_MINUTE,
      perDay: env.AI_DAILY_BUDGET,
      reservedPerDay: env.AI_RESERVED_PER_DAY,
    };
    providers.push({
      provider: new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL),
      quota: new AiQuota("gemini", db, limiter, limits),
    });
  }
  if (env.GROQ_API_KEY) {
    const limits = {
      perMinute: env.GROQ_PER_MINUTE,
      perDay: env.GROQ_DAILY_BUDGET,
      reservedPerDay: env.GROQ_RESERVED_PER_DAY,
    };
    providers.push({
      provider: new GroqProvider(env.GROQ_API_KEY, env.GROQ_MODEL),
      quota: new AiQuota("groq", db, limiter, limits),
    });
  }
  return providers;
}

export function createLlm(env: Env, db: Db, limiter: RateLimiter, log: Logger): Llm {
  const providers = createProviders(env, db, limiter);
  if (providers.length === 0) {
    log.info({}, "No AI key is set: using templates, the local chat filter and the keyword router");
    return noLlm;
  }
  return new ProviderChain(providers, log);
}
