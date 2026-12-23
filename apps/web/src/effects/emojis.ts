import { pickWeighted, type Reaction, type ReactionCounts, type Rng } from "@krikbuzz/shared";
import { countAll, LOOKS } from "../lib/reactions";
import { mix, progress, type Box, type Effect, type Point } from "./draw";

const RISES_FOR = 1_500;
/** The emojis of one second do not all start together. */
const SPREAD = 400;

interface Emoji {
  text: string;
  startsAt: number;
  from: Point;
  size: number;
  /** Which way it swings, from -1 to 1. */
  swing: number;
}

/** Emojis that rise from the bottom of a box, one for each reaction, but never more than `most` at a time. */
export class FloatingEmojis implements Effect {
  /** Grows while new ones come. */
  duration = 0;
  private emojis: Emoji[] = [];

  constructor(
    private readonly box: Box,
    private readonly size: number,
    private readonly most: number,
    private readonly rng: Rng,
  ) {}

  /** One emoji for a tap by this fan, right where they tapped. */
  addMine(reaction: Reaction, from: Point, time: number): void {
    this.add(time, 1, () => ({ text: LOOKS[reaction].emoji, startsAt: time, from }));
  }

  /** The reactions of one second. When there are too many to show, the mix of the four stays the same. */
  addCrowd(counts: ReactionCounts, time: number): void {
    const kinds = Object.entries(counts) as [Reaction, number][];
    this.add(time, Math.min(countAll(counts), Math.ceil(this.most / 2)), () => ({
      text: LOOKS[pickWeighted(kinds, this.rng)].emoji,
      startsAt: time + this.rng() * SPREAD,
      from: {
        x: this.box.x + this.size + this.rng() * (this.box.width - 2 * this.size),
        y: this.box.y + this.box.height,
      },
    }));
  }

  private add(time: number, count: number, make: () => Pick<Emoji, "text" | "startsAt" | "from">): void {
    this.emojis = this.emojis.filter((emoji) => time < emoji.startsAt + RISES_FOR);
    for (let left = Math.min(count, this.most - this.emojis.length); left > 0; left--) {
      this.emojis.push({ ...make(), size: this.size * (0.8 + this.rng() * 0.4), swing: this.rng() * 2 - 1 });
    }
    this.duration = Math.max(0, ...this.emojis.map((emoji) => emoji.startsAt + RISES_FOR));
  }

  draw(context: CanvasRenderingContext2D, time: number): void {
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const { text, startsAt, from, size, swing } of this.emojis) {
      const share = (time - startsAt) / RISES_FOR;
      if (share < 0 || share >= 1) continue;
      context.save();
      context.globalAlpha = 1 - progress(share, 0.65, 1);
      context.translate(
        from.x + Math.sin(share * 5 + swing * 3) * size * 0.5 * swing,
        mix(from.y, this.box.y, share),
      );
      const grown = progress(share, 0, 0.12);
      context.scale(grown, grown);
      context.font = `${size}px sans-serif`;
      context.fillText(text, 0, 0);
      context.restore();
    }
  }
}
