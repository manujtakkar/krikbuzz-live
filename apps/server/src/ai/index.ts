import type { Db } from "../db/client";
import type { Env } from "../env";
import type { Logger } from "../logger";
import { DailyBudget } from "./budget";
import { ProviderChain } from "./chain";
import { noLlm, type Llm } from "./llm";
import { GeminiProvider, GroqProvider } from "./providers";

/** Gemini first, then Groq, for whichever keys are set. */
export function createProviders(env: Env): (GeminiProvider | GroqProvider)[] {
  return [
    ...(env.GEMINI_API_KEY ? [new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL)] : []),
    ...(env.GROQ_API_KEY ? [new GroqProvider(env.GROQ_API_KEY, env.GROQ_MODEL)] : []),
  ];
}

export function createLlm(env: Env, db: Db, log: Logger): Llm {
  const providers = createProviders(env);
  if (providers.length === 0) {
    log.info({}, "No AI key is set: using templates, the local chat filter and the keyword router");
    return noLlm;
  }
  return new ProviderChain(providers, new DailyBudget(db, env.AI_DAILY_BUDGET), log);
}
