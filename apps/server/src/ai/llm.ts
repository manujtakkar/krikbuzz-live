/** The one interface every AI feature uses. It knows nothing about providers. */
export interface LlmRequest {
  /** What the call is for. Used in logs and by fakes in tests. */
  purpose: "moderation" | "commentary" | "ask" | "summary";
  system: string;
  user: string;
  maxTokens: number;
  /** Total time allowed, including the retry and the second provider. */
  timeoutMs: number;
}

export interface Llm {
  /** False when no provider is configured, all are resting after errors, or a limit is reached. */
  isAvailable(purpose: LlmRequest["purpose"]): boolean;
  /** Returns text that should be JSON. Throws if no provider can answer in time. */
  complete(request: LlmRequest): Promise<string>;
}

export class LlmUnavailableError extends Error {}

/** Used when no API key is set. Every feature then uses its fallback. */
export const noLlm: Llm = {
  isAvailable: () => false,
  complete: async () => {
    throw new LlmUnavailableError("No AI provider is configured");
  },
};

/** Parses a JSON reply, allowing for the code fence some models add. Throws if it is not JSON. */
export function parseJsonReply(text: string): unknown {
  return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
}
