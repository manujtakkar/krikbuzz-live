import { createRng } from "@krikbuzz/shared";
import { progress, type Box, type Point } from "./draw";

const COLORS = ["#ffcf5c", "#f5eedc", "#ff9a8d", "#5aa3e8", "#8fd9b6"];
/** The air slows the paper down in about this time. After that it only falls. In milliseconds. */
const SLOWS_IN = 260;

/**
 * Paper bursts out of one point, slows down in the air and falls. It gets smaller at the end, so nothing
 * vanishes suddenly. Returns a function that draws the picture `time` milliseconds after the burst.
 */
export function confetti(from: Point, stage: Box, endsAt: number, seed: number) {
  const rng = createRng(seed);
  const size = Math.min(stage.width, stage.height);
  const pieces = Array.from({ length: size > 300 ? 90 : 30 }, (_, index) => {
    // Mostly upwards, and some to all sides.
    const angle = -Math.PI / 2 + (rng() + rng() - 1) * 2.4;
    const strength = 0.25 + rng() * 0.75;
    return {
      color: COLORS[index % COLORS.length]!,
      reach: {
        x: Math.cos(angle) * strength * stage.width * 0.62,
        y: Math.sin(angle) * strength * stage.height * 0.5,
      },
      // The whole stage in about 2.5 seconds.
      fall: (stage.height / 2_500) * (0.7 + rng() * 0.6),
      width: Math.max(5, size * (0.02 + rng() * 0.016)),
      turn: rng() * Math.PI,
      spin: (rng() - 0.5) * 0.012,
      tumble: 0.004 + rng() * 0.006,
    };
  });

  return (context: CanvasRenderingContext2D, time: number): void => {
    if (time < 0) return;
    const thrown = 1 - Math.exp(-time / SLOWS_IN);
    const left = 1 - progress(time, endsAt - 260, endsAt);
    for (const { color, reach, fall, width, turn, spin, tumble } of pieces) {
      context.save();
      context.translate(
        from.x + reach.x * thrown,
        from.y + reach.y * thrown + fall * (time - SLOWS_IN * thrown),
      );
      context.rotate(turn + spin * time);
      context.scale(left, left * Math.cos(turn + tumble * time));
      context.fillStyle = color;
      context.fillRect(-width / 2, -width / 3, width, (width * 2) / 3);
      context.restore();
    }
  };
}
