import { createRng, type Direction, type Rng } from "@krikbuzz/shared";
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

/** Where a six hits the glass, as shares of the stage. The off side is on the left, as on the ground. */
export const IMPACTS: Record<Direction, Point> = {
  straight: { x: 0.5, y: 0.52 },
  "long-off": { x: 0.25, y: 0.74 },
  cover: { x: 0.15, y: 0.6 },
  point: { x: 0.15, y: 0.42 },
  "third man": { x: 0.25, y: 0.27 },
  "fine leg": { x: 0.75, y: 0.27 },
  "square leg": { x: 0.85, y: 0.42 },
  "long-on": { x: 0.75, y: 0.74 },
};

/** All times are in milliseconds after the ball has left its path and comes at the screen. */
export const IMPACT_AT = 200;
const FADES_AT = 750;
const ENDS_AT = 1_100;

const RAYS = 13;
/** How far each ring of cracks is from the impact, as shares of the size. */
const RINGS = [0, 0.07, 0.17, 0.34, 0.62, 1.3];
/** How many of the pieces inside each ring fall out. */
const FALLING = [1, 0.95, 0.65, 0.16, 0];

export interface Piece {
  middle: Point;
  /** Around the middle of the piece. */
  corners: Point[];
  /** From 1 at the impact to 0 far away. Close to the impact the cracks are brighter. */
  nearness: number;
  /** How much light the piece catches, from 0 to 1. */
  shine: number;
  /** When it falls out, after the impact. Null for a piece that holds. */
  fallsAt: number | null;
  /** Pixels per millisecond. */
  speed: Point;
  /** Turns, and tumbles over, per millisecond. */
  spin: number;
  tumble: number;
}

/** Breaks the glass around 0, 0 into pieces: rays from the impact, crossed by rings. */
export function planGlass(size: number, rng: Rng): Piece[] {
  const around = (range: number) => (rng() - 0.5) * 2 * range;
  const turns = Array.from({ length: RAYS }, (_, ray) => ((ray + rng() * 0.7) / RAYS) * 2 * Math.PI);
  const grid = RINGS.map((ring) =>
    turns.map((turn) => {
      const radius = ring * size * (1 + around(0.2));
      const angle = turn + around(0.08);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }),
  );

  return FALLING.flatMap((share, ring) =>
    turns.map((_, ray) => {
      const next = (ray + 1) % RAYS;
      const [inner, outer] = [grid[ring]!, grid[ring + 1]!];
      const outline = [outer[ray]!, inner[ray]!, inner[next]!, outer[next]!];
      const middle = {
        x: outline.reduce((sum, { x }) => sum + x, 0) / 4,
        y: outline.reduce((sum, { y }) => sum + y, 0) / 4,
      };
      // The pieces at the impact burst away from it. The others only lose their hold.
      const push = ring === 0 ? 0.006 : 0.0005;
      return {
        middle,
        corners: outline.map(({ x, y }) => ({ x: x - middle.x, y: y - middle.y })),
        nearness: 1 - Math.min(1, Math.hypot(middle.x, middle.y) / size),
        shine: rng(),
        fallsAt: rng() < share ? ring * 110 + rng() * 240 * Math.min(1, ring) : null,
        speed: { x: middle.x * push * (0.6 + rng()), y: middle.y * push * (0.6 + rng()) },
        spin: around(0.003),
        tumble: around(0.007),
      };
    }),
  );
}

/** A six comes out of the picture and breaks the glass of the screen. */
export function glassBreak(scene: Scene, direction: Direction, word: Word, seed: number): Effect {
  const { stage, bat } = scene;
  const impact = {
    x: stage.x + IMPACTS[direction].x * stage.width,
    y: stage.y + IMPACTS[direction].y * stage.height,
  };
  const size = Math.hypot(stage.width, stage.height) * 0.6;
  const ballSize = Math.max(9, Math.min(stage.width, stage.height) * 0.075);
  const pieces = planGlass(size, createRng(seed));
  /** Pixels per millisecond², so that a piece falls through the stage in 0.8 s on any screen. */
  const gravity = (2 * stage.height) / 800 ** 2;

  function drawPiece(context: CanvasRenderingContext2D, piece: Piece, time: number, opacity: number) {
    const fallen = piece.fallsAt === null ? 0 : Math.max(0, time - piece.fallsAt);
    const { middle, speed, shine, nearness } = piece;
    context.save();
    context.translate(
      impact.x + middle.x + speed.x * fallen,
      impact.y + middle.y + speed.y * fallen + (gravity * fallen ** 2) / 2,
    );
    context.rotate(piece.spin * fallen);
    context.scale(Math.cos(piece.tumble * fallen), 1);
    context.beginPath();
    for (const { x, y } of piece.corners) context.lineTo(x, y);
    context.globalAlpha = opacity;
    context.fillStyle = `rgba(225, 242, 255, ${fallen > 0 ? 0.12 + shine * 0.25 : 0.02 + shine * 0.09})`;
    context.fill();
    context.lineWidth = mix(0.7, 1.7, nearness);
    context.strokeStyle = `rgba(255, 255, 255, ${fallen > 0 ? 0.85 : mix(0.3, 0.95, nearness)})`;
    context.stroke();
    context.restore();
  }

  function drawFlight(context: CanvasRenderingContext2D, time: number) {
    // Straight at the viewer, so it seems slow at first and then fills the picture.
    const share = progress(time, 0, IMPACT_AT);
    const near = share ** 2.2;
    const rise = Math.sin(share * Math.PI) * stage.height * 0.12;
    const at = { x: mix(bat.x, impact.x, near), y: mix(bat.y, impact.y, near) - rise };
    drawBall(context, at, mix(2, ballSize, near), time / 45);
  }

  return {
    duration: ENDS_AT,
    draw(context, time) {
      const after = time - IMPACT_AT;
      if (after < 0) return drawFlight(context, time);

      const opacity = 1 - progress(time, FADES_AT, ENDS_AT);
      context.save();
      if (after < 170) {
        // The cracks run outwards: only what they have reached is drawn.
        context.beginPath();
        context.arc(impact.x, impact.y, size * 1.4 * easeOut(after / 170), 0, 2 * Math.PI);
        context.clip();
      }
      const isStanding = (piece: Piece) => piece.fallsAt === null || piece.fallsAt > after;
      for (const piece of pieces) if (isStanding(piece)) drawPiece(context, piece, after, opacity);
      context.restore();

      drawWord(context, scene, word, after - 40, ENDS_AT - IMPACT_AT - 40);
      for (const piece of pieces) if (!isStanding(piece)) drawPiece(context, piece, after, opacity);

      // The ball drops from the glass.
      const drop = { x: impact.x + after * 0.02, y: impact.y + gravity * after ** 2 };
      if (drop.y < stage.y + stage.height + ballSize) drawBall(context, drop, ballSize, after / 160);
    },
  };
}
