import type { Logger } from "../logger";
import { LlmUnavailableError, type Llm, type LlmRequest } from "./llm";
import { ProviderError, type Provider } from "./providers";
import type { AiQuota } from "./quota";

const REST_MS = 60_000;
/** A bad key or model name will not fix itself in a minute. */
const REST_AFTER_REJECTION_MS = 10 * 60_000;
const FAILURES_BEFORE_REST = 2;
/** Share of the time the first provider may use when a second one is waiting. */
const FIRST_PROVIDER_SHARE = 0.6;

interface Slot {
  provider: Provider;
  failures: number;
  restingUntil: number;
}

/** Tries each provider in order, and leaves a provider alone for a while when it is struggling. */
export class ProviderChain implements Llm {
  private readonly slots: Slot[];

  constructor(
    providers: Provider[],
    private readonly quota: AiQuota,
    private readonly log: Logger,
  ) {
    this.slots = providers.map((provider) => ({ provider, failures: 0, restingUntil: 0 }));
  }

  isAvailable(purpose: LlmRequest["purpose"]): boolean {
    return this.quota.isOpen(purpose) && this.ready().length > 0;
  }

  async complete(request: LlmRequest): Promise<string> {
    const deadline = Date.now() + request.timeoutMs;
    const slots = this.ready();
    for (const [index, slot] of slots.entries()) {
      const remaining = deadline - Date.now();
      const isLast = index === slots.length - 1;
      const slotDeadline = Date.now() + (isLast ? remaining : remaining * FIRST_PROVIDER_SHARE);
      const answer = await this.tryProvider(slot, request, slotDeadline);
      if (answer !== null) return answer;
    }
    throw new LlmUnavailableError(`No AI provider could answer (${request.purpose})`);
  }

  private ready(): Slot[] {
    return this.slots.filter((slot) => slot.restingUntil <= Date.now());
  }

  /** One call and at most one retry. Returns null when this provider cannot answer. */
  private async tryProvider(slot: Slot, request: LlmRequest, deadline: number): Promise<string | null> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const timeLeft = deadline - Date.now();
      if (timeLeft <= 0) return null;
      if (!(await this.quota.take(request.purpose))) {
        throw new LlmUnavailableError(`The AI limit is reached (${request.purpose})`);
      }
      try {
        const answer = await withTimeout(timeLeft, (signal) => slot.provider.complete(request, signal));
        slot.failures = 0;
        return answer;
      } catch (error) {
        this.recordFailure(slot, error, request.purpose);
        if (slot.restingUntil > Date.now()) return null;
      }
    }
    return null;
  }

  private recordFailure(slot: Slot, error: unknown, purpose: string): void {
    slot.failures += 1;
    const status = error instanceof ProviderError ? error.status : null;
    if (status === 429) {
      this.rest(slot, (error as ProviderError).retryAfterMs ?? REST_MS);
    } else if (status !== null && status >= 400 && status < 500) {
      this.rest(slot, REST_AFTER_REJECTION_MS);
    } else if (slot.failures >= FAILURES_BEFORE_REST) {
      this.rest(slot, REST_MS);
    }
    const message = error instanceof Error ? error.message : String(error);
    this.log.warn({ provider: slot.provider.name, purpose, status, message }, "AI request failed");
  }

  private rest(slot: Slot, durationMs: number): void {
    slot.restingUntil = Date.now() + durationMs;
    slot.failures = 0;
  }
}

/** Rejects on time even if the provider ignores the abort signal. */
async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timed out after ${Math.round(ms)} ms`));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
