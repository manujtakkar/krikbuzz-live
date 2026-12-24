import { memo } from "react";
import { createRng } from "@krikbuzz/shared";
import { onCircle, pathThrough, PITCH_END, project, VIEW, type Place } from "../lib/ground";

/** Everything that never moves: grass, pitch, rope and stands. Drawn once, wider than the view. */
export const GroundScenery = memo(function GroundScenery() {
  return (
    <g>
      <defs>
        <clipPath id="grass">
          <path d={circle(1.06)} />
        </clipPath>
        <radialGradient id="floodlight" cx="0.5" cy="0.45" r="0.65">
          <stop offset="0" stopColor="#fff0d0" stopOpacity="0.3" />
          <stop offset="0.6" stopColor="#fff0d0" stopOpacity="0.07" />
          <stop offset="1" stopColor="#04100b" stopOpacity="0.45" />
        </radialGradient>
        <path id="board-line" d={BOARD_LINE} />
        <radialGradient id="lamp">
          <stop offset="0" stopColor="#fff0d0" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff0d0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d0e1f" stopOpacity="0" />
          <stop offset="1" stopColor="#0d0e1f" />
        </linearGradient>
        <linearGradient id="stand-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d0e1f" />
          <stop offset="1" stopColor="#0d0e1f" stopOpacity="0" />
        </linearGradient>
      </defs>

      {TIERS.map(({ from, to, fill }) => (
        <path key={fill} d={ring(from, to)} fill={fill} />
      ))}
      {CROWD.map(({ color, d }, index) => (
        <path
          key={color}
          d={d}
          stroke={color}
          strokeWidth="1.9"
          strokeLinecap="round"
          className="crowd"
          style={{ animationDelay: `calc(var(--moment) + ${index * 70}ms)` }}
        />
      ))}
      <rect x="-400" y="-4" width="1200" height="26" fill="url(#stand-shade)" />
      <rect x="-400" y="110" width="1200" height="90" fill="url(#dusk)" />
      <rect x="-400" y="199" width="1200" height="80" fill="#0d0e1f" />
      <ellipse cx="30" cy="-8" rx="150" ry="70" fill="url(#lamp)" />
      <ellipse cx="370" cy="-8" rx="150" ry="70" fill="url(#lamp)" />

      <path d={circle(1.06)} fill="#1a5237" />
      <g clipPath="url(#grass)">
        {MOWN.map((d) => (
          <path key={d} d={d} fill="#226845" />
        ))}
      </g>
      <path
        d={circle(0.52)}
        fill="none"
        stroke="#fff6ea"
        strokeOpacity="0.4"
        strokeDasharray="0.1 5"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
      <path d={pitch(0.055, PITCH_END + 0.05)} fill="#a98f5c" />
      <path d={CREASES} stroke="#fff6ea" strokeWidth="1" strokeOpacity="0.85" />
      <path d={circle(1.06)} fill="url(#floodlight)" />
      <path d={ROPE} fill="none" stroke="#fff6ea" strokeWidth="1.6" strokeOpacity="0.9" />
    </g>
  );
});

function circle(radius: number): string {
  return pathThrough(
    Array.from({ length: 72 }, (_, index) => onCircle(index * 5, radius)),
    true,
  );
}

export const ROPE = circle(1);

/** The heads of the row in front of you. Your own card goes up from here. */
export const FrontRow = memo(function FrontRow() {
  return <path d={HEADS} stroke="#080914" strokeWidth="13" strokeLinecap="round" aria-hidden="true" />;
});
const HEADS = Array.from({ length: 58 }, (_, index) => {
  const rng = createRng(index + 90);
  // Lower in the middle, so nobody blocks the view.
  const rise = Math.min(1, Math.abs(index - 28.5) / 13) * 9;
  const y = VIEW.height + 6 - rise - rng() * 4;
  return `M${-320 + index * 18 + rng() * 5} ${y.toFixed(1)}v.01m-3 14h8`;
}).join("");

type Edge = [radius: number, height: number];
/** The visible part of the stands: everything but the seats right below the camera. */
const ARC = Array.from({ length: 61 }, (_, index) => -150 + index * 5);

/** A sloping strip around the ground, from its lower front edge to its higher back edge. */
export function ring([r1, h1]: Edge, [r2, h2]: Edge, angles = ARC): string {
  const front = angles.map((angle) => onCircle(angle, r1, h1));
  const back = angles.map((angle) => onCircle(angle, r2, h2)).reverse();
  return pathThrough([...front, ...back], true);
}

/** The boards stop where the camera would see only their backs. */
const BOARD_ARC = ARC.filter((angle) => Math.abs(angle) <= 110);
export const BOARDS = ring([1.075, 0], [1.08, 0.055], BOARD_ARC);
const BOARD_LINE = pathThrough(BOARD_ARC.map((angle) => onCircle(angle, 1.078, 0.014)));
const TIERS: { from: Edge; to: Edge; fill: string }[] = [
  { from: [1.12, 0.05], to: [1.32, 0.2], fill: "#242859" },
  { from: [1.32, 0.2], to: [1.34, 0.25], fill: "#141632" },
  { from: [1.34, 0.25], to: [1.62, 0.5], fill: "#20234f" },
];

const strip = (z1: number, z2: number) =>
  pathThrough(
    [
      { x: -1.2, z: z1, h: 0 },
      { x: 1.2, z: z1, h: 0 },
      { x: 1.2, z: z2, h: 0 },
      { x: -1.2, z: z2, h: 0 },
    ],
    true,
  );
const MOWN = Array.from({ length: 7 }, (_, index) => strip(-1.1 + index * 0.32, -0.94 + index * 0.32));

const pitch = (halfWidth: number, halfLength: number) =>
  pathThrough(
    [
      { x: -halfWidth, z: -halfLength, h: 0 },
      { x: halfWidth, z: -halfLength, h: 0 },
      { x: halfWidth, z: halfLength, h: 0 },
      { x: -halfWidth, z: halfLength, h: 0 },
    ],
    true,
  );
const line = (z: number) =>
  pathThrough([
    { x: -0.05, z, h: 0 },
    { x: 0.05, z, h: 0 },
  ]);
const CREASES = line(PITCH_END - 0.05) + line(-PITCH_END + 0.05);

/** A seat in the lower or upper tier. */
export function seat(rng: () => number, widest = 135): Place {
  const isUpper = rng() < 0.6;
  const [[r1, h1], [r2, h2]] = isUpper ? [TIERS[2]!.from, TIERS[2]!.to] : [TIERS[0]!.from, TIERS[0]!.to];
  const depth = 0.08 + rng() * 0.86;
  return onCircle((rng() * 2 - 1) * widest, r1 + (r2 - r1) * depth, h1 + (h2 - h1) * depth + 0.012);
}

/** A few paths of many dots, which is far cheaper to draw than a thousand elements. */
const CROWD = ["#fff6ea", "#ff8a3d", "#4cc3ff", "#b5b8da", "#ff4d7e"].map((color, index) => {
  const rng = createRng(index + 1);
  const dots = Array.from({ length: 210 }, () => {
    const { x, y } = project(seat(rng));
    return `M${x.toFixed(1)} ${y.toFixed(1)}h.01`;
  });
  return { color, d: dots.join("") };
});
