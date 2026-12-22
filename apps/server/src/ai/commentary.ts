import { createHash } from "node:crypto";
import { z } from "zod";
import { formatBallNumber, getPlayer, type Delivery, type WicketKind } from "@krikbuzz/shared";
import { parseJsonReply, type Llm } from "./llm";
import { findUngroundedClaim } from "./validate";

export const BATCH_SIZE = 20;
const MAX_LENGTH = 180;

/** Everything the model is told about a ball. It comes from the ball alone, so it can be cached. */
export interface BallFacts {
  ball: string;
  batter: string;
  bowler: string;
  outcome: string;
  /** All runs from the ball. */
  runs: number;
  batRuns: number;
  extraType: Delivery["extraType"];
  boundary: 4 | 6 | null;
  freeHit: boolean;
  wicket: { kind: WicketKind; playerOut: string; fielder: string | null } | null;
}

export function ballFacts(ball: Delivery): BallFacts {
  const { wicket } = ball;
  return {
    ball: formatBallNumber(ball),
    batter: getPlayer(ball.strikerId).name,
    bowler: getPlayer(ball.bowlerId).name,
    outcome: describeOutcome(ball),
    runs: ball.batRuns + ball.extraRuns,
    batRuns: ball.batRuns,
    extraType: ball.extraType,
    boundary: ball.boundary,
    freeHit: ball.freeHit,
    wicket: wicket && {
      kind: wicket.kind,
      playerOut: getPlayer(wicket.playerOutId).name,
      fielder: wicket.fielderId ? getPlayer(wicket.fielderId).name : null,
    },
  };
}

function describeOutcome({ wicket, extraType, extraRuns, batRuns, boundary }: Delivery): string {
  const runs = (count: number) => `${count} run${count === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (extraType === "wide") parts.push(`wide, ${runs(extraRuns)}`);
  if (extraType === "noball") parts.push("no-ball");
  if (extraType === "bye") parts.push(`${runs(extraRuns)} as byes`);
  if (extraType === "legbye") parts.push(`${runs(extraRuns)} as leg-byes`);
  if (boundary === 4) parts.push("FOUR");
  else if (boundary === 6) parts.push("SIX");
  else if (batRuns > 0) parts.push(`${runs(batRuns)} off the bat`);
  if (wicket) parts.push(wicket.kind === "runout" ? "WICKET, run out" : `WICKET, ${wicket.kind}`);
  return parts.join(", ") || "dot ball, no run";
}

export function factsKey(facts: BallFacts): string {
  return `ball:${createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 32)}`;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** The feed does not know the shot, the field or the type of delivery, so neither may the text. */
const UNKNOWN_DETAILS =
  /\b(covers?|mid-?\s?wicket|mid-?\s?o(n|ff)|long-?\s?o(n|ff)|third man|fine leg|square|point|slips?|gully|yorker|bouncer|googly|full toss|length|pull(s|ed)?|hook(s|ed)?|cuts?|sweeps?|swept|drives?|driven|drove|flick(s|ed)?|spin(s|ner|ning)?|swing(s|ing)?|seam(s|er)?|pace|metres?|meters?|kph|mph)\b/i;

const KIND_WORDS: [RegExp, WicketKind[]][] = [
  [/\b(caught|catch|catches)\b/i, ["caught"]],
  [/\blbw\b/i, ["lbw"]],
  [/\bstump(ed|ing)\b/i, ["stumped"]],
  [/\brun[- ]out\b/i, ["runout"]],
  [/\b(bowled|castled)\b/i, ["bowled", "caught", "lbw"]],
  [/\b(wicket|dismiss(ed|al)|departs?|out!)/i, ["bowled", "caught", "lbw", "stumped", "runout"]],
];

/** Returns the reason a line is not acceptable, or null when it says nothing beyond the facts. */
export function findCommentaryProblem(text: string, facts: BallFacts): string | null {
  if (text.length < 8 || text.length > MAX_LENGTH) return "length";
  const { wicket } = facts;
  const names = [facts.batter, facts.bowler, wicket?.playerOut, wicket?.fielder].filter(
    (name) => name != null,
  );
  const [over, ball] = facts.ball.split(".").map(Number);
  const numbers = [Number(facts.ball), over!, ball!, facts.runs, facts.batRuns, facts.runs - facts.batRuns];
  const claim = findUngroundedClaim(text, { names, numbers });
  if (claim) return claim;

  const detail = UNKNOWN_DETAILS.exec(text);
  if (detail) return `unknown detail "${detail[0]}"`;
  if (/\b(boundary|rope)\b/i.test(text) && !facts.boundary) return "boundary that did not happen";
  if (/\b(four|fours)\b/i.test(text) && facts.batRuns !== 4 && facts.runs !== 4)
    return "four that did not happen";
  if (/\b(six|sixer|maximum)\b/i.test(text) && facts.boundary !== 6) return "six that did not happen";
  if (/\bwide\b/i.test(text) && facts.extraType !== "wide") return "wide that did not happen";
  if (/\bfree[- ]hit\b/i.test(text) && !facts.freeHit && facts.extraType !== "noball") return "free hit";
  for (const [pattern, kinds] of KIND_WORDS) {
    if (pattern.test(text) && !(wicket && kinds.includes(wicket.kind)))
      return "dismissal that did not happen";
  }
  if (wicket && !/\b(out|wicket|gone|bowled|caught|catch|lbw|stumped|dismissed|departs)\b/i.test(text)) {
    return "missing wicket";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Writing with the model
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You write one-line live cricket commentary for a scores app.
You get a JSON array of balls. For each one write a lively sentence of 8 to 22 words.

Rules:
- Use only the facts given for that ball. Use only the player names given for that ball.
- Use no number, score, milestone, record or statistic that is not in its facts. Write numbers as digits.
- You do not know the shot, the direction, the fielding position, the speed or the type of delivery, so do
  not mention any. Describe the result, the mood and the contest instead.
- If there is a wicket, say how the player got out and name them.
- Vary the openings. No hashtags, no emoji.

Reply with only this JSON: {"lines": [{"i": 0, "text": "..."}, ...]} with one entry for every ball.`;

const reply = z.object({ lines: z.array(z.object({ i: z.number().int(), text: z.string() })) });

/**
 * Asks for one line per ball in a single call. Lines that fail validation are asked for once more.
 * The result has null where no acceptable line was written. Throws only if the first call fails.
 */
export async function writeCommentary(
  llm: Llm,
  balls: BallFacts[],
  timeoutMs: number,
): Promise<(string | null)[]> {
  const results = await askForLines(llm, balls, timeoutMs);
  const failed = balls.map((_, index) => index).filter((index) => results[index] === null);
  if (failed.length === 0) return results;
  try {
    const second = await askForLines(
      llm,
      failed.map((index) => balls[index]!),
      timeoutMs,
    );
    failed.forEach((index, position) => (results[index] = second[position] ?? null));
  } catch {
    // Keep the good lines from the first call.
  }
  return results;
}

async function askForLines(llm: Llm, balls: BallFacts[], timeoutMs: number): Promise<(string | null)[]> {
  const answer = await llm.complete({
    purpose: "commentary",
    system: SYSTEM_PROMPT,
    user: JSON.stringify(balls.map((facts, i) => ({ i, ...facts }))),
    maxTokens: 80 * balls.length + 100,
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
    const line = text.trim();
    if (facts && findCommentaryProblem(line, facts) === null) results[i] = line;
  }
  return results;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

type Template = (facts: BallFacts, surname: Record<"batter" | "bowler", string>) => string;

const TEMPLATES: Record<string, Template[]> = {
  dot: [
    (_f, s) => `No run. ${s.bowler} keeps ${s.batter} quiet.`,
    (_f, s) => `Dot ball. ${s.batter} cannot get ${s.bowler} away.`,
    (_f, s) => `Tidy from ${s.bowler}, and nothing in it for ${s.batter}.`,
    (_f, s) => `${s.batter} looks for a gap and finds none.`,
  ],
  runs: [
    (f, s) => `${s.batter} takes ${f.runs} off ${s.bowler}.`,
    (f, s) => `${f.runs} to ${s.batter}, and the score keeps moving.`,
    (f, s) => `${s.batter} works ${s.bowler} away for ${f.runs}.`,
  ],
  four: [
    (_f, s) => `FOUR! ${s.batter} beats the field off ${s.bowler}.`,
    (_f, s) => `Four more. ${s.batter} finds the rope against ${s.bowler}.`,
    (_f, s) => `That races away for four. ${s.bowler} can only watch ${s.batter}.`,
  ],
  six: [
    (_f, s) => `SIX! ${s.batter} launches ${s.bowler} into the crowd.`,
    (_f, s) => `All the way! ${s.batter} takes on ${s.bowler} and wins.`,
    (_f, s) => `Up, up and gone for six. ${s.batter} is enjoying this.`,
  ],
  wide: [
    (f, s) => `Wide from ${s.bowler}. ${f.runs} to the total.`,
    (f, s) => `${s.bowler} strays, and the umpire signals wide. ${f.runs} added.`,
  ],
  noball: [
    (f, s) => `No-ball from ${s.bowler}, worth ${f.runs}. A free hit follows.`,
    (f, s) => `${s.bowler} oversteps. ${f.runs} added, and ${s.batter} gets a free hit.`,
  ],
  bye: [(f, s) => `Past ${s.batter} and the keeper. ${f.runs} in byes.`],
  legbye: [(f, s) => `Off the pads of ${s.batter}. ${f.runs} in leg-byes.`],
  bowled: [
    (_f, s) => `Bowled him! ${s.bowler} knocks over the stumps of ${s.batter}.`,
    (_f, s) => `Through the gate. ${s.batter} is bowled by ${s.bowler}.`,
  ],
  caught: [
    (f, s) => `Caught! ${s.batter} picks out ${last(f.wicket!.fielder!)} and ${s.bowler} has a wicket.`,
    (f, s) => `In the air and taken by ${last(f.wicket!.fielder!)}. ${s.batter} has to go.`,
  ],
  lbw: [(_f, s) => `LBW! Up goes the finger, and ${s.batter} falls to ${s.bowler}.`],
  stumped: [
    (f, s) => `Stumped! ${last(f.wicket!.fielder!)} is quick, and ${s.batter} is short of the crease.`,
  ],
  runout: [
    (f) => `Run out! ${last(f.wicket!.fielder!)} catches ${last(f.wicket!.playerOut)} short of the crease.`,
    (f) => `A mix-up, and ${last(f.wicket!.playerOut)} is run out by ${last(f.wicket!.fielder!)}.`,
  ],
};

const last = (name: string) => name.split(" ").at(-1)!;

/** A plain line written by code. `variant` picks among the choices, so neighbours differ. */
export function templateLine(facts: BallFacts, variant: number): string {
  const kind =
    facts.wicket?.kind ??
    facts.extraType ??
    (facts.boundary === 4 ? "four" : facts.boundary === 6 ? "six" : facts.runs > 0 ? "runs" : "dot");
  const options = TEMPLATES[kind]!;
  return options[variant % options.length]!(facts, {
    batter: last(facts.batter),
    bowler: last(facts.bowler),
  });
}
