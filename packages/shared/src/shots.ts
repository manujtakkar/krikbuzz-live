import { pick, pickWeighted, type Rng } from "./random";
import type { Delivery, Direction, Shot, Stroke, Zone } from "./types";

/** How often the ball goes to each part of the ground, and the strokes that send it there. */
const ALONG_THE_GROUND: [Zone, number][] = [
  ["cover", 20],
  ["midwicket", 18],
  ["square leg", 13],
  ["point", 12],
  ["long on", 12],
  ["long off", 10],
  ["fine leg", 8],
  ["third man", 7],
];
const IN_THE_AIR: [Zone, number][] = [
  ["long on", 28],
  ["midwicket", 28],
  ["long off", 20],
  ["square leg", 16],
  ["cover", 8],
];
const STROKES: Record<Zone, Stroke[]> = {
  "fine leg": ["glance"],
  "square leg": ["pull", "sweep"],
  midwicket: ["pull", "flick"],
  "long on": ["drive"],
  "long off": ["drive"],
  cover: ["drive"],
  point: ["cut"],
  "third man": ["cut"],
};

/**
 * Chooses a stroke and a direction that fit what happened. The simulator calls this last and with its
 * own random numbers, so it can never change the score of a scripted match.
 */
export function chooseShot(
  ball: Omit<Delivery, "shot">,
  keeperId: string | undefined,
  rng: Rng,
): Shot | null {
  if (ball.extraType === "wide") return null;
  if (ball.extraType === "bye" || ball.extraType === "legbye") return { stroke: "miss", zone: null };

  const kind = ball.wicket?.kind;
  if (kind === "bowled" || kind === "lbw" || kind === "stumped") return { stroke: "miss", zone: null };
  if (kind === "caught" && ball.wicket!.fielderId === keeperId) return { stroke: "edge", zone: null };
  if (kind === "caught" || ball.boundary === 6) {
    const zone = pickWeighted(IN_THE_AIR, rng);
    const isStraight = STROKES[zone][0] === "drive";
    return { stroke: isStraight ? "loft" : pick(STROKES[zone], rng), zone };
  }
  if (ball.batRuns === 0 && !kind) {
    const roll = rng();
    if (roll < 0.4) return { stroke: "block", zone: null };
    if (roll < 0.6) return { stroke: "miss", zone: null };
  }
  const zone = pickWeighted(ALONG_THE_GROUND, rng);
  return { stroke: pick(STROKES[zone], rng), zone };
}

/**
 * The direction of a six is the zone that the commentary names, or the one next to it. So the picture never
 * contradicts the words. Midwicket is not one of the eight directions, so it always becomes a neighbour.
 */
const DIRECTION_OF: Record<Zone, [Direction, number][]> = {
  "fine leg": [["fine leg", 1]],
  "square leg": [
    ["square leg", 2],
    ["fine leg", 1],
  ],
  midwicket: [
    ["square leg", 1],
    ["long-on", 1],
  ],
  "long on": [
    ["long-on", 2],
    ["straight", 1],
  ],
  "long off": [
    ["long-off", 2],
    ["straight", 1],
  ],
  cover: [
    ["cover", 2],
    ["point", 1],
  ],
  point: [["point", 1]],
  "third man": [["third man", 1]],
};

export const chooseDirection = (zone: Zone, rng: Rng): Direction => pickWeighted(DIRECTION_OF[zone], rng);
