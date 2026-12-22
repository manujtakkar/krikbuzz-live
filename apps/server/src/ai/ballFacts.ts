import { createHash } from "node:crypto";
import {
  formatBallNumber,
  getPlayer,
  type Delivery,
  type Stroke,
  type WicketKind,
  type Zone,
} from "@krikbuzz/shared";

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
  stroke: Stroke | null;
  /** Where the ball went. */
  zone: Zone | null;
  wicket: { kind: WicketKind; playerOut: string; fielder: string | null } | null;
}

export function ballFacts(ball: Delivery): BallFacts {
  const { wicket, shot } = ball;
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
    stroke: shot?.stroke ?? null,
    zone: shot?.zone ?? null,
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

const hash = (facts: object) => createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 32);

/** The same facts always give the same key, so a line is written once and used again. */
export const factsKey = (language: "en" | "hi", facts: BallFacts) => `ball:${language}:${hash(facts)}`;

/** Where English lines were stored before strokes and directions were recorded. */
export const olderKey = ({ stroke: _stroke, zone: _zone, ...facts }: BallFacts) => `ball:${hash(facts)}`;

/** The kinds of ball that templates tell apart. */
export type Occasion = WicketKind | "wide" | "noball" | "bye" | "legbye" | "four" | "six" | "runs" | "dot";

export function occasionOf({ wicket, extraType, boundary, runs }: BallFacts): Occasion {
  if (wicket) return wicket.kind;
  if (extraType) return extraType;
  if (boundary) return boundary === 6 ? "six" : "four";
  return runs > 0 ? "runs" : "dot";
}

export const surname = (name: string) => name.split(" ").at(-1)!;
