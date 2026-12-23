import { setTimeout } from "node:timers/promises";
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
/** Share of the time that the last provider gets before a second request sets off. */
const PATIENCE_SHARE = 0.5;

const AGAIN = Symbol("worth another request");
type Reply = string | typeof AGAIN | null;

/** A provider and what we allow ourselves to ask of it. */
export interface LimitedProvider {
  provider: Provider;
  quota: AiQuota;
}

interface Slot extends LimitedProvider {
  failures: number;
  restingUntil: number;
}

/**
 * Tries each provider in order. One that has reached its limit is skipped, and one that is struggling is
 * left alone for a while.
 */
export class ProviderChain implements Llm {
  private readonly slots: Slot[];

  constructor(
    providers: LimitedProvider[],
    private readonly log: Logger,
  ) {
    this.slots = providers.map((each) => ({ ...each, failures: 0, restingUntil: 0 }));
  }

  isAvailable(purpose: LlmRequest["purpose"]): boolean {
    return this.ready(purpose).length > 0;
  }

  async complete(request: LlmRequest): Promise<string> {
    const deadline = Date.now() + request.timeoutMs;
    const slots = this.ready(request.purpose);
    for (const [index, slot] of slots.entries()) {
      const remaining = deadline - Date.now();
      const isLast = index === slots.length - 1;
      const slotDeadline = Date.now() + (isLast ? remaining : remaining * FIRST_PROVIDER_SHARE);
      const answer = await this.tryProvider(slot, request, slotDeadline, isLast);
      if (answer !== null) return answer;
    }
    throw new LlmUnavailableError(`Every AI provider failed or is at its limit (${request.purpose})`);
  }

  private ready(purpose: LlmRequest["purpose"]): Slot[] {
    return this.slots.filter((slot) => slot.restingUntil <= Date.now() && slot.quota.isOpen(purpose));
  }

  /**
   * One request and at most one more: after an error, or when the first is slow. An answer usually takes
   * a second or two, but some requests hang, and then a new one is faster than waiting. The next provider
   * is better still, so only the last one gets a second request for being slow.
   */
  private async tryProvider(
    slot: Slot,
    request: LlmRequest,
    deadline: number,
    isLast: boolean,
  ): Promise<string | null> {
    const done = new AbortController();
    const first = this.send(slot, request, deadline, done.signal);
    // Nobody waits for commentary.
    const mayOvertake = isLast && request.purpose !== "commentary";
    const patience = (deadline - Date.now()) * PATIENCE_SHARE;
    const early = await (mayOvertake
      ? Promise.race([first, setTimeout(patience, AGAIN, { signal: done.signal })])
      : first);
    const answer =
      early === AGAIN ? await firstAnswer([first, this.send(slot, request, deadline, done.signal)]) : early;
    done.abort();
    return answer;
  }

  /** Returns the answer, AGAIN after an error that may pass, or null when this provider cannot help. */
  private async send(slot: Slot, request: LlmRequest, deadline: number, done: AbortSignal): Promise<Reply> {
    const timeLeft = deadline - Date.now();
    if (timeLeft <= 0 || slot.restingUntil > Date.now()) return null;
    if (!(await slot.quota.take(request.purpose))) return null;
    try {
      const answer = await withTimeout(timeLeft, done, (signal) => slot.provider.complete(request, signal));
      slot.failures = 0;
      return answer;
    } catch (error) {
      // The other request was faster, so this one was stopped. That is not the provider's fault.
      if (done.aborted) return null;
      this.recordFailure(slot, error, request.purpose);
      return isTooLarge(error) ? null : AGAIN;
    }
  }

  private recordFailure(slot: Slot, error: unknown, purpose: string): void {
    slot.failures += 1;
    const status = error instanceof ProviderError ? error.status : null;
    if (status === 429) {
      this.rest(slot, (error as ProviderError).retryAfterMs ?? REST_MS);
    } else if (isTooLarge(error)) {
      // Only this request was too much. A chat message is shorter and still fits.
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

/** Groq answers 413 when one request asks for more tokens than its plan allows in a minute. */
const isTooLarge = (error: unknown) => error instanceof ProviderError && error.status === 413;

/** The first text of several requests, or null when none brings one. */
function firstAnswer(requests: Promise<Reply>[]): Promise<string | null> {
  const texts = requests.map(async (request) => {
    const reply = await request;
    if (typeof reply !== "string") throw new Error("No answer");
    return reply;
  });
  return Promise.any(texts).catch(() => null);
}

/** Rejects on time, or as soon as `done`, even if the provider ignores the signal. */
async function withTimeout<T>(
  ms: number,
  done: AbortSignal,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.any([done, AbortSignal.timeout(Math.ceil(ms))]);
  const stopped = new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error(`No answer after ${Math.round(ms)} ms`)));
  });
  return Promise.race([run(signal), stopped]);
}
