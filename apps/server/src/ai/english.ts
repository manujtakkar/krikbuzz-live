import type { Stroke } from "@krikbuzz/shared";
import { occasionOf, surname, type BallFacts, type Occasion } from "./ballFacts";
import { checkLine } from "./check";
import type { Voice } from "./commentary";
import { ENGLISH_WORDS } from "./englishWords";

const MAX_LENGTH = 180;

const PROMPT = `You write one-line live cricket commentary for a scores app.
You get a JSON array of balls. For each one write a lively sentence of 8 to 20 words.

Rules:
- Each ball stands alone. You know nothing about other balls, the over, the match or the players' form. So
  never write another, again, more, continues, starts, finishes, first, last or next.
- Name the batter or the bowler. Use only the player names given for that ball.
- Use only its own numbers, as digits.
- "stroke" is what the batter did and "zone" is where the ball went. Mention them when they are given, and
  never any other stroke, direction or fielding position.
- You do not know the speed or the type of delivery, so do not mention them.
- If there is a wicket, say how the player got out and name them.
- Vary the openings. No hashtags, no emoji.
- When a ball has "refused", your last line for it was turned down for that reason. Write a different one.

A program refuses every line with a word it does not know. It knows words for what happened, when they are
true of that ball: four, six, boundary, rope, dot, wicket, out, caught, bowled, beaten, defends, wide, no-ball,
free hit and so on. Besides those and the facts of the ball, it knows only:
${[...ENGLISH_WORDS.safe].join(" ")}

Reply with only this JSON: {"lines": [{"i": 0, "text": "..."}, ...]} with one entry for every ball.`;

/** The model is not told the over, because then it would write about it. */
const brief = ({ ball: _ball, ...facts }: BallFacts) => facts;

function findProblem(text: string, facts: BallFacts): string | null {
  if (text.length < 8 || text.length > MAX_LENGTH) return "too short or too long";
  const problem = checkLine(ENGLISH_WORDS, text, facts);
  if (problem) return problem;
  const saysOut = /\b(out|wicket|gone|bowled|caught|catch|lbw|stumped|dismissed|departs|falls)\b/i.test(text);
  return facts.wicket && !saysOut ? "it leaves out the wicket" : null;
}

const VERBS: Record<Stroke, string> = {
  drive: "drives",
  cut: "cuts",
  pull: "pulls",
  flick: "flicks",
  sweep: "sweeps",
  glance: "glances",
  loft: "lofts",
  edge: "edges",
  block: "blocks",
  miss: "misses",
};

/** The words a template can use. */
function wordsFor(facts: BallFacts) {
  const { stroke, zone, wicket } = facts;
  const isDeep = zone !== null && /^(long|fine|third)/.test(zone);
  return {
    batter: surname(facts.batter),
    bowler: surname(facts.bowler),
    fielder: wicket?.fielder ? surname(wicket.fielder) : "the fielder",
    out: wicket ? surname(wicket.playerOut) : "",
    runs: facts.runs,
    hits: stroke ? VERBS[stroke] : "plays",
    zone: zone ?? "the gap",
    away: zone ? `${isDeep ? "to" : "through"} ${zone}` : "away",
  };
}
type Words = ReturnType<typeof wordsFor>;

const TEMPLATES: Record<Exclude<Occasion, "dot">, ((w: Words) => string)[]> = {
  runs: [
    (w) => `${w.batter} ${w.hits} ${w.bowler} ${w.away} for ${w.runs}.`,
    (w) => `${w.runs} to the total. ${w.batter} ${w.hits} it ${w.away}.`,
    (w) => `${w.batter} finds the gap at ${w.zone} and takes ${w.runs}.`,
  ],
  four: [
    (w) => `FOUR! ${w.batter} ${w.hits} ${w.bowler} ${w.away}.`,
    (w) => `That races away ${w.away}. Four to ${w.batter}.`,
    (w) => `${w.batter} ${w.hits} it ${w.away} for four, and ${w.bowler} can only watch.`,
  ],
  six: [
    (w) => `SIX! ${w.batter} sends ${w.bowler} over ${w.zone} and into the crowd.`,
    (w) => `All the way! ${w.batter} clears the rope at ${w.zone}.`,
    (w) => `Up, up and gone over ${w.zone}. Six to ${w.batter}.`,
  ],
  wide: [
    (w) => `Wide from ${w.bowler}. ${w.runs} to the total.`,
    (w) => `${w.bowler} strays, and the umpire signals wide. ${w.runs} added.`,
  ],
  noball: [
    (w) => `No-ball from ${w.bowler}, worth ${w.runs}. A free hit follows.`,
    (w) => `${w.bowler} oversteps. ${w.runs} added, and ${w.batter} gets a free hit.`,
  ],
  bye: [(w) => `Past ${w.batter} and the keeper. ${w.runs} in byes.`],
  legbye: [(w) => `Off the pads of ${w.batter}. ${w.runs} in leg-byes.`],
  bowled: [
    (w) => `Bowled him! ${w.bowler} knocks over the stumps of ${w.batter}.`,
    (w) => `Through the gate. ${w.batter} is bowled by ${w.bowler}.`,
  ],
  caught: [
    (w) => `Caught! ${w.fielder} holds on, and ${w.batter} has to go.`,
    (w) => `In the air and taken by ${w.fielder}. ${w.bowler} has the wicket of ${w.batter}.`,
  ],
  lbw: [(w) => `LBW! Up goes the finger, and ${w.batter} falls to ${w.bowler}.`],
  stumped: [(w) => `Stumped! ${w.fielder} is quick, and ${w.batter} is short of the crease.`],
  runout: [
    (w) => `Run out! Sharp throw from ${w.fielder}, and ${w.out} is short of the crease.`,
    (w) => `${w.out} is run out by ${w.fielder}, and has to go.`,
  ],
};
/** A dot ball depends on what the batter tried. */
const DOTS: Record<"block" | "miss" | "fielded", ((w: Words) => string)[]> = {
  block: [
    (w) => `Solid defence from ${w.batter}. No run.`,
    (w) => `${w.batter} blocks ${w.bowler}. Dot ball.`,
  ],
  miss: [
    (w) => `Beaten! ${w.bowler} gets one past ${w.batter}.`,
    (w) => `Played and missed. A good delivery from ${w.bowler} to ${w.batter}.`,
  ],
  fielded: [
    (w) => `${w.batter} ${w.hits} it to ${w.zone}, but the fielder is there. No run.`,
    (w) => `Dot ball. ${w.batter} finds the fielder at ${w.zone}.`,
  ],
};

function template(facts: BallFacts, variant: number): string {
  const occasion = occasionOf(facts);
  const { stroke } = facts;
  const options =
    occasion === "dot"
      ? DOTS[stroke === "block" || stroke === "miss" ? stroke : "fielded"]
      : TEMPLATES[occasion];
  return options[variant % options.length]!(wordsFor(facts));
}

export const ENGLISH: Voice = { language: "en", prompt: PROMPT, brief, findProblem, template };
