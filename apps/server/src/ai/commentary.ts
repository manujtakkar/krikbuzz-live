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

/** Called for each line that the check refused. */
export type OnRejected = (line: string, problem: string, facts: BallFacts) => void;

const reply = z.object({ lines: z.array(z.object({ i: z.number().int(), text: z.string() })) });

/**
 * Asks for one line per ball in a single call. Lines that fail the check are asked for once more.
 * The result has null where no acceptable line was written. Throws only if the first call fails.
 */
export async function writeCommentary(
  llm: Llm,
  voice: Voice,
  balls: BallFacts[],
  timeoutMs: number,
  onRejected?: OnRejected,
): Promise<(string | null)[]> {
  const results = await askForLines(llm, voice, balls, timeoutMs, onRejected);
  const failed = balls.map((_, index) => index).filter((index) => results[index] === null);
  if (failed.length === 0) return results;
  try {
    const again = failed.map((index) => balls[index]!);
    const second = await askForLines(llm, voice, again, timeoutMs, onRejected);
    failed.forEach((index, position) => (results[index] = second[position] ?? null));
  } catch {
    // Keep the good lines from the first call.
  }
  return results;
}

async function askForLines(
  llm: Llm,
  voice: Voice,
  balls: BallFacts[],
  timeoutMs: number,
  onRejected?: OnRejected,
): Promise<(string | null)[]> {
  const answer = await llm.complete({
    purpose: "commentary",
    system: voice.prompt,
    user: JSON.stringify(balls.map((facts, i) => ({ i, ...voice.brief(facts) }))),
    // Devanagari takes about three times as many tokens as English.
    maxTokens: (voice.language === "hi" ? 220 : 80) * balls.length + 100,
    timeoutMs,
  });
  const results = balls.map((): string | null => null);
  let lines: z.output<typeof reply>["lines"] = [];
  try {
    lines = reply.parse(parseJsonReply(answer)).lines;
  } catch {
    return results; // Unreadable, so every line counts as failed and is asked for again.
  }
  for (const { i, text } of lines) {
    const facts = balls[i];
    if (!facts) continue;
    const line = text.trim();
    const problem = voice.findProblem(line, facts);
    if (problem === null) results[i] = line;
    else onRejected?.(line, problem, facts);
  }
  return results;
}
