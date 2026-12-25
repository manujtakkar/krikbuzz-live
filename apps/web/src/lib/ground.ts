import type { BallMessage, Zone } from "@krikbuzz/shared";

/**
 * The ground as a TV camera high behind the bowler sees it. Distances are measured in boundary
 * lengths from the middle of the pitch: x to the right, z away from the camera, h above the grass.
 */
export interface Place {
  x: number;
  z: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
  /** Pixels per boundary length here. Far things are smaller. */
  scale: number;
}

export const VIEW = { width: 400, height: 250 };
const CAMERA = { height: 1.5, distance: 3.2, zoom: 560, horizon: -132 };

export function project({ x, z, h }: Place): Point {
  const scale = CAMERA.zoom / (CAMERA.distance + z);
  return { x: VIEW.width / 2 + x * scale, y: CAMERA.horizon + (CAMERA.height - h) * scale, scale };
}

const middleOfPitch = { x: 200, y: 118 };

/** A point on a circle around the middle. The angle is in degrees, clockwise from the far side. */
export function onCircle(angle: number, radius: number, h = 0): Place {
  const turn = (angle * Math.PI) / 180;
  return { x: Math.sin(turn) * radius, z: Math.cos(turn) * radius, h };
}

/** Half the length of the pitch. It is drawn larger than life, or it would be a speck. */
export const PITCH_END = 0.3;
export const BAT: Place = { x: 0, z: PITCH_END - 0.03, h: 0.04 };
export const KEEPER: Place = { x: 0, z: PITCH_END + 0.13, h: 0 };

/** Directions from the bat for a right-hander, so the off side is on the left of the picture. */
const ZONE_ANGLE: Record<Zone, number> = {
  "fine leg": 35,
  "square leg": 85,
  midwicket: 125,
  "long on": 160,
  "long off": 200,
  cover: 235,
  point: 275,
  "third man": 325,
};

/** How far from the bat each fielder stands. 1 is on the rope. */
const FIELD: Record<Zone, number> = {
  "fine leg": 0.88,
  "square leg": 0.9,
  midwicket: 0.86,
  "long on": 0.9,
  "long off": 0.9,
  cover: 0.62,
  point: 0.6,
  "third man": 0.86,
};
export const FIELDERS = Object.entries(FIELD).map(([zone, share]) => ({
  zone: zone as Zone,
  home: fromBat(ZONE_ANGLE[zone as Zone], share),
}));

/** The place that far from the bat towards the rope, where 1 is on the rope. */
export function fromBat(angle: number, share: number, h = 0): Place {
  const { x, z } = onCircle(angle, 1);
  // The bat is not in the middle, so the rope is not equally far away in every direction.
  const along = BAT.z * z;
  const toRope = -along + Math.sqrt(along ** 2 + 1 - BAT.z ** 2);
  return { x: x * toRope * share, z: BAT.z + z * toRope * share, h };
}

export interface Step {
  /** Milliseconds after the bowler lets go. */
  at: number;
  place: Place;
}

export interface Play {
  /** Where the ball is, from the bowler's hand to where it ends. */
  steps: Step[];
  /** The part of the steps after the bat, drawn as a line on the grass. Empty if nothing was hit. */
  line: Step[];
  endsAt: number;
  /** The fielder who goes to the ball. */
  fielder: Zone | null;
  /** How many times the batters run. */
  runs: number;
  moment: "four" | "six" | "out" | null;
  /**
   * False when nobody recorded where the ball went, as in the real matches. Then it is not drawn after
   * the bat, because a guess would look like a fact.
   */
  isTracked: boolean;
}

export const HIT_AT = 380;
/** A six meets the glass of the screen this long before it would come down. Until then the camera follows it. */
export const GLASS_BEFORE_END = 180;
/** When the camera goes back to the pitch, for a ball that ends then, and a bowler who runs in then. */
export const returnsAt = (endsAt: number, runInAt: number) => Math.min(endsAt + 900, runInAt + 350);

/** Part of the flat picture that a camera shows: how much it is enlarged, and the point in its middle. */
export interface Shot2d {
  at: number;
  zoom: number;
  x: number;
  y: number;
}

/** The camera over the flat ground: on the pitch until the ball is hit, then with the ball, then back. */
export function followFlat(play: Play, runInAt: number): Shot2d[] {
  const pitch = { zoom: 1.35, ...middleOfPitch };
  const back = returnsAt(play.endsAt, runInAt);
  const isFollowing = play.line.length > 1;
  const path = isFollowing ? play.line : [];
  const closest = play.moment === "six" ? 1.5 : 1.85;
  const shots = path.map(({ at, place }, index) => {
    const { x, y } = project(place);
    // The first steps turn the camera, so that it does not jump from the pitch to the ball.
    const share = Math.min(1, index / 9);
    const ease = share * share * (3 - 2 * share);
    return {
      at,
      zoom: pitch.zoom + (closest - pitch.zoom) * ease,
      x: pitch.x + (x - pitch.x) * ease,
      y: pitch.y + (y - pitch.y) * ease,
    };
  });
  const last = shots.at(-1) ?? { ...pitch };
  return [
    { at: 0, ...pitch },
    { at: HIT_AT - 1, ...pitch },
    ...shots,
    { ...last, at: back },
    { at: back + 550, ...pitch },
  ];
}

/** The pace of a replay after the bat. 1 is real time. */
export const SLOW_MOTION = 0.42;

/** What the boards, the big word and the effects say about a big moment. */
export const SHOUTS = {
  en: { four: "FOUR", six: "SIX", out: "OUT" },
  hi: { four: "चौका", six: "छक्का", out: "आउट" },
};

/** How far the ball goes along the ground for each number of runs. */
const REACH = [0.5, 0.64, 0.8, 0.93, 1.03, 1.03, 1.03];

/** Turns one stored ball into movement. The same ball always gives the same play. */
export function planPlay(ball: BallMessage): Play {
  const { shot, wicket, extraType, extraRuns, boundary } = ball;
  const run = extraType === "wide" ? extraRuns - 1 : extraType === "noball" ? ball.batRuns : ball.runs;
  const toRope = boundary !== null || run >= 4;
  const hitsStumps = wicket?.kind === "bowled" || wicket?.kind === "lbw";
  // These end at the stumps or with the keeper, so they need no recorded direction.
  const isTracked = shot !== null || extraType === "wide" || hitsStumps || wicket?.kind === "stumped";
  // A few degrees either way, so that two drives to cover do not look the same.
  const swing = ((ball.seq * 37) % 21) - 10;

  let hit: Step[];
  let end: Place;
  if (!isTracked) {
    hit = [{ at: HIT_AT, place: BAT }];
  } else if (shot?.zone) {
    const angle = ZONE_ANGLE[shot.zone] + swing;
    if (boundary === 6) hit = flight(BAT, fromBat(angle, 1.26, 0.16), 0.64, 1_250);
    else if (wicket?.kind === "caught") hit = flight(BAT, fromBat(angle, 0.84, 0.07), 0.5, 1_150);
    else hit = roll(BAT, fromBat(angle, REACH[ball.batRuns]!), 480 + REACH[ball.batRuns]! * 480);
  } else if (extraType === "bye" || extraType === "legbye") {
    const angle = (extraType === "bye" ? 8 : 55) + swing;
    hit = roll(BAT, fromBat(angle, REACH[extraRuns]!), 900);
  } else if (shot?.stroke === "block") {
    hit = roll(BAT, fromBat(180 + swing * 4, 0.14), 420);
  } else if (hitsStumps) {
    end = { x: 0, z: PITCH_END, h: 0.03 };
    hit = flight(BAT, end, 0, 90);
  } else {
    // Past the bat to the keeper. A wide goes further from the stumps.
    end = { ...KEEPER, x: extraType === "wide" ? 0.07 * (swing < 0 ? -1 : 1) : 0.01, h: 0.05 };
    hit = flight(BAT, end, 0, 170);
  }

  const wasPlayed = shot !== null && shot.stroke !== "miss";
  const isExtra = extraType === "bye" || extraType === "legbye";
  const steps = [...bowl(extraType === "wide" ? hit.at(-1)!.place.x * 0.8 : 0), ...hit];
  return {
    steps,
    line: isTracked && (wasPlayed || isExtra) ? hit : [],
    // Without a path, the big moment still comes about as late as it would with one.
    endsAt: steps.at(-1)!.at + (isTracked ? 0 : toRope ? 900 : wicket ? 600 : 0),
    fielder: toRope ? null : (shot?.zone ?? null),
    runs: toRope ? 0 : wicket?.kind === "runout" ? 1 : run,
    moment: wicket ? "out" : boundary === 6 ? "six" : toRope ? "four" : null,
    isTracked,
  };
}

export const BATTER: Place = { x: -0.03, z: PITCH_END - 0.04, h: 0 };
export const PARTNER: Place = { x: 0.045, z: -PITCH_END + 0.04, h: 0 };
export const BOWLER: Place = { x: -0.045, z: -PITCH_END - 0.02, h: 0 };
const BOWLER_MARK: Place = { x: -0.07, z: -PITCH_END - 0.4, h: 0 };

/** Where the players run for one ball. `runInAt` is when the bowler starts again for the next one. */
export function movesOf(
  play: Play,
  runInAt: number,
): Record<"bowler" | "batter" | "partner" | "fielder", Step[]> {
  const cross = (from: Place, to: Place) =>
    Array.from({ length: play.runs + 1 }, (_, index) => ({
      at: HIT_AT + index * 480,
      place: index % 2 === 0 ? from : to,
    }));
  const fielder = FIELDERS.find(({ zone }) => zone === play.fielder);
  const run = (from: Place, to: Place) => (play.runs > 0 ? [{ at: 0, place: from }, ...cross(from, to)] : []);
  return {
    bowler: [
      { at: 0, place: BOWLER },
      { at: 500, place: BOWLER },
      { at: 1_300, place: BOWLER_MARK },
      { at: runInAt, place: BOWLER_MARK },
      { at: runInAt + 700, place: BOWLER },
    ],
    batter: run(BATTER, { ...BATTER, z: PARTNER.z }),
    partner: run(PARTNER, { ...PARTNER, z: BATTER.z }),
    fielder: fielder
      ? [
          { at: 0, place: fielder.home },
          { at: HIT_AT, place: fielder.home },
          { at: play.endsAt, place: { ...play.steps.at(-1)!.place, h: 0 } },
        ]
      : [],
  };
}

/** From the hand, off the pitch, to the bat. */
function bowl(x: number): Step[] {
  return [
    { at: 0, place: { x: 0.03, z: -PITCH_END, h: 0.13 } },
    { at: HIT_AT * 0.7, place: { x: x * 0.6 + 0.01, z: 0.1, h: 0.004 } },
  ];
}

const SAMPLES = 28;

/** Along the grass, slowing down on the way. */
function roll(from: Place, to: Place, duration: number): Step[] {
  return sample(duration, (t) => between(from, to, 1 - (1 - t) ** 1.7));
}

/** Through the air. `peak` is the height gained halfway. */
function flight(from: Place, to: Place, peak: number, duration: number): Step[] {
  return sample(duration, (t) => {
    const place = between(from, to, t);
    return { ...place, h: place.h + 4 * peak * t * (1 - t) };
  });
}

function sample(duration: number, placeAt: (share: number) => Place): Step[] {
  return Array.from({ length: SAMPLES + 1 }, (_, index) => ({
    at: HIT_AT + (duration * index) / SAMPLES,
    place: placeAt(index / SAMPLES),
  }));
}

const between = (a: Place, b: Place, t: number): Place => ({
  x: a.x + (b.x - a.x) * t,
  z: a.z + (b.z - a.z) * t,
  h: a.h + (b.h - a.h) * t,
});

/** An SVG path through these places. */
export function pathThrough(places: Place[], close = false): string {
  const points = places.map((place) => {
    const { x, y } = project(place);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `M${points.join("L")}${close ? "Z" : ""}`;
}

/** How much of the drawn line lies behind each step, from 0 to 1. It keeps the line level with the ball. */
export function shareDrawn(line: Step[]): number[] {
  const points = line.map((step) => project(step.place));
  let length = 0;
  const lengths = points.map((point, index) => {
    const last = points[index - 1] ?? point;
    return (length += Math.hypot(point.x - last.x, point.y - last.y));
  });
  return lengths.map((each) => (length === 0 ? 1 : each / length));
}
