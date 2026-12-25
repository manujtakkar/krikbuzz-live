import { z } from "zod";
import type { Delivery } from "@krikbuzz/shared";
import { ballFacts, type BallFacts } from "./ballFacts";
import { parseJsonReply, type Llm } from "./llm";

export const BATCH_SIZE = 20;

/**
 * What a line can begin with. Taking turns keeps neighbours from sounding the same. These are in English
 * for Hindi too: when they were in Hindi, the model read them out ("Batter's name Miller, ...").
 * Not "a shout": in cricket that is an appeal, and the model wrote about appeals that never happened. Not
 * "the place or the result" either, which it copied: "The place or the result is four runs".
 */
const OPENINGS = [
  "an exclamation",
  "the name of the batter",
  "the ball",
  "the name of the bowler",
  "one or two words of praise or pity",
];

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

/** A line that shows the model what we want, and the ball it is about. */
export type Example = [ball: BallFacts, line: string];

/** A dot ball from Eshan Bhotkar to Ishvar Talekar, with the given changes. */
export const exampleBall = (change: Partial<Delivery>): BallFacts =>
  ballFacts({
    innings: 1,
    over: 8,
    ballInOver: 3,
    strikerId: "lcl-1",
    nonStrikerId: "lcl-2",
    bowlerId: "hbh-10",
    batRuns: 0,
    boundary: null,
    extraType: null,
    extraRuns: 0,
    freeHit: false,
    wicket: null,
    shot: null,
    ...change,
  });

export const listExamples = (examples: Example[], brief: Voice["brief"]): string =>
  examples.map(([ball, line]) => `${JSON.stringify(brief(ball))}\n${line}`).join("\n");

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

/** Asks for one line per ball in a single call, and checks each one. Throws if the call fails. */
export async function writeLines(
  llm: Llm,
  voice: Voice,
  jobs: Job[],
  timeoutMs: number,
  onRejected?: OnRejected,
): Promise<Result[]> {
  const balls = jobs.map(({ facts, refused }, i) => ({
    i,
    ...voice.brief(facts),
    open: OPENINGS[i % OPENINGS.length],
    refused,
  }));
  const answer = await llm.complete({
    purpose: "commentary",
    system: voice.prompt,
    user: JSON.stringify(balls),
    // Devanagari takes about three times as many tokens as English.
    maxTokens: (voice.language === "hi" ? 220 : 80) * jobs.length + 100,
    timeoutMs,
  });
  const lines = readLines(answer);
  if (!lines) onRejected?.(answer, "the whole answer could not be read", jobs[0]!.facts);
  const results = jobs.map((): Result => ({ refused: "there was no line for this ball" }));
  for (const { i, text } of lines ?? []) {
    const job = jobs[i];
    if (!job) continue;
    const line = text.trim();
    const problem = voice.findProblem(line, job.facts);
    if (problem) onRejected?.(line, problem, job.facts);
    results[i] = problem ? { refused: problem } : { line };
  }
  return results;
}

function readLines(answer: string): z.output<typeof reply>["lines"] | null {
  try {
    return reply.parse(parseJsonReply(answer)).lines;
  } catch {
    return null;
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
