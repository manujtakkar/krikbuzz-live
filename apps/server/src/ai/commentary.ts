import { z } from "zod";
import type { BallFacts } from "./ballFacts";
import { parseJsonReply, type Llm } from "./llm";

export const BATCH_SIZE = 20;

/** Everything that differs between two languages. The steps around it are the same for both. */
export interface Voice {
  language: "en" | "hi";
  prompt: string;
  /** The facts as the model sees them. */
  brief(facts: BallFacts): object;
  /** Returns the reason a line is not acceptable, or null when it says nothing beyond the facts. */
  findProblem(text: string, facts: BallFacts): string | null;
  /** A plain line written by code. `variant` picks among the choices, so neighbours differ. */
  template(facts: BallFacts, variant: number): string;
}

/** A ball to write about. After a refusal it says why, so that the model can do better. */
export interface Job {
  facts: BallFacts;
  refused?: string;
}

/** A line that passed the check, or the reason why there is none. */
export type Result = { line: string } | { refused: string };

/** Called for each line that the check refused. */
export type OnRejected = (line: string, problem: string, facts: BallFacts) => void;

const reply = z.object({ lines: z.array(z.object({ i: z.number().int(), text: z.string() })) });

/** Asks for one line per ball in a single call, and checks each one. Throws only if the call fails. */
export async function writeLines(
  llm: Llm,
  voice: Voice,
  jobs: Job[],
  timeoutMs: number,
  onRejected?: OnRejected,
): Promise<Result[]> {
  const answer = await llm.complete({
    purpose: "commentary",
    system: voice.prompt,
    user: JSON.stringify(jobs.map(({ facts, refused }, i) => ({ i, ...voice.brief(facts), refused }))),
    // Devanagari takes about three times as many tokens as English.
    maxTokens: (voice.language === "hi" ? 220 : 80) * jobs.length + 100,
    timeoutMs,
  });
  const results = jobs.map((): Result => ({ refused: "there was no line for this ball" }));
  for (const { i, text } of readLines(answer)) {
    const job = jobs[i];
    if (!job) continue;
    const line = text.trim();
    const problem = voice.findProblem(line, job.facts);
    if (problem) onRejected?.(line, problem, job.facts);
    results[i] = problem ? { refused: problem } : { line };
  }
  return results;
}

/** An answer that cannot be read counts as no lines at all. */
function readLines(answer: string): z.output<typeof reply>["lines"] {
  try {
    return reply.parse(parseJsonReply(answer)).lines;
  } catch {
    return [];
  }
}

/** Writes lines and tries the refused ones once more. Null where no line passed the check. */
export async function writeCommentary(
  llm: Llm,
  voice: Voice,
  balls: BallFacts[],
  timeoutMs: number,
  onRejected?: OnRejected,
): Promise<(string | null)[]> {
  const jobs = balls.map((facts): Job => ({ facts }));
  const results = await writeLines(llm, voice, jobs, timeoutMs, onRejected);
  const again = results.flatMap((result, index) =>
    "refused" in result ? [{ index, facts: balls[index]!, refused: result.refused }] : [],
  );
  if (again.length > 0) {
    // When this call fails, the good lines from the first one are kept.
    const second = await writeLines(llm, voice, again, timeoutMs, onRejected).catch(() => []);
    second.forEach((result, position) => (results[again[position]!.index] = result));
  }
  return results.map((result) => ("line" in result ? result.line : null));
}
