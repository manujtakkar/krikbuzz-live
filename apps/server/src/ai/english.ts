import { shortNameOf, type Stroke } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";
import { checkLine } from "./check";
import { exampleBall, listExamples, type Example, type Voice } from "./commentary";
import { ENGLISH_WORDS } from "./englishWords";
import { fillTemplate, type Templates } from "./templates";

const MAX_LENGTH = 180;

/** Shown to the model. A test makes sure that each one passes the check for its ball. */
export const ENGLISH_EXAMPLES: Example[] = [
  [
    exampleBall({ batRuns: 4, boundary: 4, shot: { stroke: "drive", zone: "cover" } }),
    "Cracked through cover! Talekar finds the gap, and it races away to the rope.",
  ],
  [
    exampleBall({ batRuns: 4, boundary: 4, shot: { stroke: "pull", zone: "midwicket" } }),
    "Bhotkar pays the price. Talekar swivels, and nobody can stop it at midwicket.",
  ],
  [
    exampleBall({ batRuns: 6, boundary: 6, shot: { stroke: "loft", zone: "long on" } }),
    "Talekar gets under it and launches it over long on. Six, and the crowd is on its feet!",
  ],
  [
    exampleBall({ batRuns: 1, shot: { stroke: "flick", zone: "midwicket" } }),
    "Just a flick towards midwicket, and they scamper through for one.",
  ],
  [
    exampleBall({ batRuns: 2, shot: { stroke: "cut", zone: "point" } }),
    "Slashed away to point, and Talekar comes back for the second.",
  ],
  [
    exampleBall({ shot: { stroke: "miss", zone: null } }),
    "Beaten! Bhotkar whistles one past the bat, and Talekar has no answer.",
  ],
  [
    exampleBall({ shot: { stroke: "block", zone: null } }),
    "Nothing doing. Bhotkar asks the question, and Talekar answers with a straight bat.",
  ],
  [
    exampleBall({ shot: { stroke: "drive", zone: "cover" } }),
    "Hit hard, but straight to the fielder at cover. No run for all that effort.",
  ],
  [
    exampleBall({
      wicket: { kind: "caught", playerOutId: "lcl-1", fielderId: "hbh-5" },
      shot: { stroke: "loft", zone: "long on" },
    }),
    "Up it goes, and Tolani settles under it at long on. Got him! Talekar has to walk.",
  ],
  [
    exampleBall({
      wicket: { kind: "bowled", playerOutId: "lcl-1" },
      shot: { stroke: "miss", zone: null },
    }),
    "Timber! Bhotkar knocks over the stumps, and there is silence in the stands.",
  ],
];

const PROMPT = `You are the voice of a cricket match on the radio. You get a JSON array of balls. For each ball say
one line of 8 to 18 words that makes the listener see it: a strong verb, short words, a little surprise.

Good lines, each for the ball before it:
${listExamples(ENGLISH_EXAMPLES, brief)}

Dull lines. They read like a report, and the program refuses every line like these:
Talekar plays a drive towards long on for 1 run. (Say: Talekar strolls through for a single. Or: They take one.)
Talekar has a miss, taking a dot ball from Bhotkar. (Say: Past the bat! Or: Beaten all ends up.)
Bhotkar bowls, Talekar plays and gets a dot ball, no run.
The batter Talekar hits a boundary for four runs. The result is a boundary.
Bhotkar delivers and Talekar executes a block off the bat.

Rules:
- "open" says what the line begins with, so that neighbours sound different.
- Each ball stands alone. You know nothing about other balls, the over, the match or the players' form. So
  never write another, again, more, continues, starts, finishes, first, last or next.
- Use only the names given for that ball, and only its own numbers.
- "stroke" is what the batter did and "zone" is where the ball went. When they are given, use them, and never
  any other stroke, direction or fielding position. When they are missing, say nothing about them.
- You do not know the speed or the type of delivery, how the batter moved, or whether a fielder dived.
- If there is a wicket, say how the player got out and name them.
- No hashtags, no emoji.
- When a ball has "refused", your last line for it was turned down for that reason. Write a different one.

A program refuses every line with a word it does not know. It knows words for what happened, when they are
true of that ball: four, six, boundary, rope, dot, wicket, out, caught, bowled, beaten, defends, wide, no-ball,
free hit and so on. Besides those and the facts of the ball, it knows only:
${[...ENGLISH_WORDS.safe].join(" ")}

Reply with only this JSON: {"lines": [{"i": 0, "text": "..."}, ...]} with one entry for every ball.`;

/** The model is not told the over, because then it would write about it. */
function brief({ ball: _ball, wicket, ...facts }: BallFacts): object {
  return {
    ...facts,
    batter: shortNameOf(facts.batter),
    bowler: shortNameOf(facts.bowler),
    wicket: wicket && {
      kind: wicket.kind,
      playerOut: shortNameOf(wicket.playerOut),
      fielder: wicket.fielder && shortNameOf(wicket.fielder),
    },
  };
}

/**
 * True lines that no commentator would say. The model likes to join the facts with "plays a", "bowls," and
 * "for 1 run". A template is better than any of these, and it takes over until the model writes a good one.
 */
const DULL = new RegExp(
  [
    String.raw`^the (?:place|result)\b`,
    String.raw`\b(?:bowls|delivers)(?:,| and\b| as\b| to\b| an?\b)`,
    String.raw`\b(?:plays|plays out|executes|has|takes|gets|bowls) (?:an? |the )?(?:miss|block|drive|pull|cut|sweep|flick|glance|loft|edge|dot)\b`,
    String.raw`\b(?:for|with|hits|takes|gets|collects|scores|concedes) (?:\d+|one|four|six) runs?\b`,
    String.raw`\boff the bat\b|\bresult(?:s|ing)? in\b|\bfor a dot\b|\bthis delivery\b|\bis played by\b`,
    String.raw`\bmiss(?:es|ed) (?:the|his|a) (?:stroke|shot)\b|\bmissed stroke\b|\bmissed by\b`,
    String.raw`\bout,? (?:caught|bowled|lbw|stumped)\b|\bwicket, caught by\b|\bfrom a loft\b|\bbowls .* out\b`,
  ].join("|"),
  "i",
);
/** "The batter Klaasen", as in a list of facts. */
const TITLE = /\b[Tt]he (?:batter|batsman|bowler) \p{Lu}/u;

const SAYS_OUT = new RegExp(
  "\\b(?:out|wicket|gone|bowled|caught|catch|lbw|stumped|dismissed|departs|falls|walks?|timber|castled|trapped|" +
    "clean(?:s|ed) up|has to go|way back|got him|makes no mistake)\\b",
  "i",
);

function findProblem(text: string, facts: BallFacts): string | null {
  if (text.length < 8 || text.length > MAX_LENGTH) return "too short or too long";
  const problem = checkLine(ENGLISH_WORDS, text, facts);
  if (problem) return problem;
  const [dull] = DULL.exec(text) ?? TITLE.exec(text) ?? [];
  if (dull) return `"${dull}" reads like a report, not like a voice on the radio`;
  return facts.wicket && !SAYS_OUT.test(text) ? "it leaves out the wicket" : null;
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
  const { stroke, zone, wicket, runs } = facts;
  const isDeep = zone !== null && /^(long|fine|third)/.test(zone);
  return {
    batter: shortNameOf(facts.batter),
    bowler: shortNameOf(facts.bowler),
    fielder: wicket?.fielder ? shortNameOf(wicket.fielder) : "the fielder",
    out: wicket ? shortNameOf(wicket.playerOut) : "",
    runs,
    some: runs === 1 ? "a single" : `${runs}`,
    hits: stroke ? VERBS[stroke] : "",
    zone: zone ?? "",
    away: `${isDeep ? "to" : "through"} ${zone}`,
  };
}
type Words = ReturnType<typeof wordsFor>;

/** Quinton de Kock is "de Kock", but a sentence starts with "De Kock". */
const startWithCapitals = (line: string) =>
  line.replace(/(?<=^|[.!?] )\p{Ll}/gu, (letter) => letter.toUpperCase());

const PLAIN: Templates<Words>["plain"] = {
  dot: [
    (w) => `No run. ${w.bowler} keeps ${w.batter} quiet.`,
    (w) => `Tight from ${w.bowler}, and ${w.batter} cannot get it away.`,
    (w) => `Dot ball. ${w.batter} finds no way past the field.`,
    (w) => `${w.bowler} to ${w.batter}, and there is nothing in it for the batter.`,
  ],
  runs: [
    (w) => `${w.batter} takes ${w.some} off ${w.bowler}.`,
    (w) => `${w.batter} finds a gap, and they run ${w.some}.`,
    (w) => `Good running, and ${w.batter} collects ${w.some}.`,
    (w) => `${w.bowler} is worked away by ${w.batter} for ${w.some}.`,
  ],
  four: [
    (w) => `FOUR! ${w.batter} puts ${w.bowler} away to the rope.`,
    (w) => `Shot! ${w.batter} beats the field, and that is four.`,
    (w) => `${w.bowler} can only watch as ${w.batter} finds the boundary.`,
    (w) => `Away it goes! Four to ${w.batter}, and the crowd loves it.`,
  ],
  six: [
    (w) => `SIX! ${w.batter} sends ${w.bowler} into the crowd.`,
    (w) => `Up, up and gone! ${w.batter} clears the rope.`,
    (w) => `That is huge! ${w.batter} hits ${w.bowler} for a maximum.`,
    (w) => `All the way! The crowd is on its feet, and it is six to ${w.batter}.`,
  ],
  wide: [
    (w) => `Wide from ${w.bowler}. ${w.runs} to the total.`,
    (w) => `${w.bowler} strays, and the umpire signals wide. ${w.runs} added.`,
    (w) => `Too wide from ${w.bowler}, and ${w.batter} cannot reach it. ${w.runs} extra.`,
  ],
  noball: [
    (w) => `No-ball from ${w.bowler}, worth ${w.runs}. A free hit follows.`,
    (w) => `The umpire signals a no-ball. ${w.runs} added, and ${w.batter} gets a free hit.`,
  ],
  bye: [
    (w) => `Past ${w.batter}, and that is ${w.runs} in byes.`,
    (w) => `No bat on that one. ${w.runs} in byes.`,
  ],
  legbye: [
    (w) => `Off the pads of ${w.batter}. ${w.runs} in leg-byes.`,
    (w) => `It comes off the pads, and they take ${w.runs} in leg-byes.`,
  ],
  bowled: [
    (w) => `Bowled him! ${w.bowler} knocks over the stumps of ${w.batter}.`,
    (w) => `Timber! ${w.batter} is bowled by ${w.bowler}.`,
    (w) => `${w.bowler} cleans up ${w.batter}. What a moment!`,
  ],
  caught: [
    (w) => `Caught! ${w.fielder} holds on, and ${w.batter} has to go.`,
    (w) => `In the air and taken by ${w.fielder}. ${w.bowler} has the wicket of ${w.batter}.`,
    (w) => `${w.batter} is gone! ${w.fielder} takes the catch, and ${w.bowler} is delighted.`,
  ],
  "own catch": [
    (w) => `Caught and bowled! All the work of ${w.bowler}, and ${w.batter} has to go.`,
    (w) => `${w.batter} hits it to ${w.bowler}, who takes the catch himself. Gone!`,
  ],
  lbw: [
    (w) => `LBW! Up goes the finger, and ${w.batter} falls to ${w.bowler}.`,
    (w) => `Trapped in front! ${w.bowler} has the wicket of ${w.batter}.`,
  ],
  stumped: [
    (w) => `Stumped! ${w.fielder} is quick, and ${w.batter} is short of the crease.`,
    (w) => `Lightning hands from ${w.fielder}! ${w.batter} is stumped off ${w.bowler}.`,
  ],
  runout: [
    (w) => `Run out! ${w.fielder} is quick, and ${w.out} is short of the crease.`,
    (w) => `${w.out} is run out by ${w.fielder}, and has to go.`,
  ],
};
const WITH_SHOT: Templates<Words>["withShot"] = {
  block: [
    (w) => `Solid defence from ${w.batter}. No run.`,
    (w) => `${w.batter} blocks ${w.bowler}. Dot ball.`,
    (w) => `Straight bat from ${w.batter}, and nothing doing for ${w.bowler}.`,
    (w) => `Watchful from ${w.batter}, who gives ${w.bowler} nothing. No run.`,
  ],
  miss: [
    (w) => `Beaten! ${w.bowler} gets one past ${w.batter}.`,
    (w) => `Played and missed. A good delivery from ${w.bowler} to ${w.batter}.`,
    (w) => `${w.batter} swings and misses. A lovely ball from ${w.bowler}.`,
    (w) => `Fresh air! ${w.bowler} slips it past the bat of ${w.batter}.`,
  ],
  fielded: [
    (w) => `${w.batter} ${w.hits} it to ${w.zone}, but the fielder is there. No run.`,
    (w) => `Dot ball. ${w.batter} finds the fielder at ${w.zone}.`,
    (w) => `Well hit, but straight to the fielder at ${w.zone}. No run.`,
  ],
  runs: [
    (w) => `${w.batter} ${w.hits} ${w.bowler} ${w.away} for ${w.some}.`,
    (w) => `Nicely placed towards ${w.zone}, and ${w.batter} gets ${w.some}.`,
    (w) => `${w.batter} finds the gap at ${w.zone} and takes ${w.some}.`,
  ],
  four: [
    (w) => `FOUR! ${w.batter} ${w.hits} ${w.bowler} ${w.away}.`,
    (w) => `That races away ${w.away}. Four to ${w.batter}.`,
    (w) => `${w.batter} ${w.hits} it ${w.away} for four, and ${w.bowler} can only watch.`,
    (w) => `Shot! Nobody can stop that at ${w.zone}, and ${w.batter} has a boundary.`,
  ],
  six: [
    (w) => `SIX! ${w.batter} sends ${w.bowler} over ${w.zone} and into the crowd.`,
    (w) => `All the way! ${w.batter} clears the rope at ${w.zone}.`,
    (w) => `Up, up and gone over ${w.zone}. Six to ${w.batter}.`,
    (w) => `That is huge! ${w.batter} launches ${w.bowler} over ${w.zone}.`,
  ],
};

export const ENGLISH: Voice = {
  language: "en",
  prompt: PROMPT,
  brief,
  findProblem,
  template: (facts, variant) =>
    startWithCapitals(fillTemplate({ plain: PLAIN, withShot: WITH_SHOT }, facts, variant, wordsFor(facts))),
};
