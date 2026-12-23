import { createRng, type Rng } from "@krikbuzz/shared";
import {
  drawBall,
  drawWord,
  easeOut,
  mix,
  progress,
  type Effect,
  type Point,
  type Scene,
  type Word,
} from "./draw";

/** All times are in milliseconds after the start. */
const HIT_AT = 220;
const FADES_AT = 1_250;
const ENDS_AT = 1_550;

/** Everything is measured in heights of a stump, so it looks the same at every size. */
const WIDTH = 0.085;
const SPACING = 0.17;
/** Where the ball hits the middle stump, above the ground. */
const HIT: Point = { x: 0, y: -0.62 };

/** A piece of a stump, a bail or a splinter. */
export interface Bit {
  kind: "stump" | "bail" | "splinter";
  /** Its place at the hit. 0, 0 is the foot of the middle stump, and up is negative. */
  middle: Point;
  corners: Point[];
  /** Per millisecond. */
  speed: Point;
  spin: number;
}

/** Cuts three stumps into pieces that fit together exactly, and adds the bails and some splinters. */
export function planStumps(rng: Rng): Bit[] {
  const around = (range: number) => (rng() - 0.5) * 2 * range;
  /** Away from the ball and a little up, faster for light things. */
  const flyFrom = (middle: Point, force: number): Pick<Bit, "speed" | "spin"> => {
    const [x, y] = [middle.x - HIT.x + around(0.1), middle.y - HIT.y + around(0.1)];
    const distance = Math.hypot(x, y) + 0.15;
    const push = (force * (0.7 + rng() * 0.6)) / distance;
    return { speed: { x: x * push, y: y * push - force * 0.7 }, spin: around(0.012) };
  };

  const stumps = [-SPACING, 0, SPACING].flatMap((x) => {
    /** A crooked break across the stump, from left to right. */
    const breakAt = (y: number) =>
      [-0.5, -0.15, 0.2, 0.5].map((share) => ({ x: share * WIDTH, y: y + around(0.035) }));
    const flat = (y: number) => [-0.5, 0.5].map((share) => ({ x: share * WIDTH, y }));
    const edges = [flat(-1), breakAt(-0.76), breakAt(-0.5 + around(0.05)), breakAt(-0.22), flat(0)];
    return edges.slice(1).map((lower, index): Bit => {
      const upper = edges[index]!;
      const middle = { x, y: (upper[0]!.y + lower[0]!.y) / 2 };
      const outline = [...upper, ...[...lower].reverse()];
      return {
        kind: "stump",
        middle,
        corners: outline.map((corner) => ({ x: corner.x, y: corner.y - middle.y })),
        ...flyFrom(middle, 0.0011),
      };
    });
  });

  const bails = [-SPACING / 2, SPACING / 2].map((x): Bit => {
    const [long, thin, thick] = [SPACING * 0.47, 0.012, 0.024];
    const top = [-1, -0.55, -0.45, 0.45, 0.55, 1].map((share, index) => ({
      x: share * long,
      y: index === 2 || index === 3 ? -thick : -thin,
    }));
    const bottom = [...top].reverse().map((corner) => ({ x: corner.x, y: -corner.y }));
    return {
      kind: "bail",
      middle: { x, y: -1.02 },
      corners: [...top, ...bottom],
      speed: { x: x * 0.009 + around(0.0004), y: -0.0026 - rng() * 0.0008 },
      spin: around(0.03),
    };
  });

  const splinters = Array.from({ length: 26 }, (): Bit => {
    const middle = { x: HIT.x + around(0.12), y: HIT.y + around(0.16) };
    return {
      kind: "splinter",
      middle,
      corners: [0, 1, 2].map(() => ({ x: around(0.022), y: around(0.045) })),
      ...flyFrom(middle, 0.0021),
    };
  });
  return [...stumps, ...bails, ...splinters];
}

const COLORS = { stump: "#e2b366", bail: "#ff7a9f", splinter: "#f6dca6" };

/** The ball knocks the stumps to pieces where the word appears next. */
export function stumpsShatter(scene: Scene, word: Word, seed: number): Effect {
  const { stage } = scene;
  const height = Math.min(stage.height * 0.55, scene.word.size * 1.35);
  const foot = { x: scene.word.x, y: scene.word.y + height * 0.5 };
  const bits = planStumps(createRng(seed));
  const gravity = (2 * stage.height) / 850 ** 2;

  function drawBit(context: CanvasRenderingContext2D, bit: Bit, flown: number) {
    context.save();
    context.translate(
      foot.x + (bit.middle.x + bit.speed.x * flown) * height,
      foot.y + (bit.middle.y + bit.speed.y * flown) * height + (gravity * flown ** 2) / 2,
    );
    context.rotate(bit.spin * flown);
    context.beginPath();
    for (const { x, y } of bit.corners) context.lineTo(x * height, y * height);
    context.closePath();
    context.fillStyle = COLORS[bit.kind];
    context.fill();
    if (bit.kind === "stump") {
      // Light from the left makes it round.
      const side = (WIDTH / 2) * height;
      const shade = context.createLinearGradient(-side, 0, side, 0);
      shade.addColorStop(0, "rgba(255, 240, 200, 0.55)");
      shade.addColorStop(0.45, "rgba(255, 240, 200, 0)");
      shade.addColorStop(1, "rgba(70, 35, 0, 0.55)");
      context.fillStyle = shade;
      context.fill();
    }
    context.lineWidth = Math.max(0.5, height * 0.006);
    // Before the hit nobody should see where they will break.
    context.strokeStyle = flown > 0 ? "rgba(11, 23, 19, 0.7)" : COLORS[bit.kind];
    context.stroke();
    context.restore();
  }

  return {
    duration: ENDS_AT,
    joltsAt: HIT_AT,
    draw(context, time) {
      const flown = Math.max(0, time - HIT_AT);
      context.save();
      context.globalAlpha = 1 - progress(time, FADES_AT, ENDS_AT);
      if (flown === 0) {
        // They rise out of the ground, whole.
        context.translate(0, foot.y);
        context.scale(1, easeOut(progress(time, 0, 130)));
        context.translate(0, -foot.y);
      }
      for (const bit of bits) if (flown > 0 || bit.kind !== "splinter") drawBit(context, bit, flown);
      context.restore();

      drawWord(context, scene, word, time - HIT_AT - 60, ENDS_AT - HIT_AT - 60);

      if (flown > 0) return;
      const share = progress(time, 40, HIT_AT);
      const at = {
        x: foot.x + mix(0.55, HIT.x, share) * height,
        y: foot.y + mix(0.5, HIT.y, share) * height,
      };
      drawBall(context, at, mix(0.2, 0.065, share) * height, time / 60);
    },
  };
}
