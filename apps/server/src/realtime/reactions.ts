import { REACTIONS, type Reaction, type ReactionCounts, type ReactionsMessage } from "@krikbuzz/shared";

/** The reactions on one instance. They travel on the bus, and fans never see them in this form. */
export interface ReactionsPart {
  type: "reactions_part";
  matchId: string;
  counts: ReactionCounts;
}

/**
 * Adds up the reactions of all instances and tells the fans here the total, at most once a second,
 * however many instances there are. Nothing is stored: what was told is forgotten.
 */
export class Reactions {
  /** Taps on this instance that the others do not know about yet. */
  private here: ReactionCounts = {};
  /** What all instances have reported since the fans here were last told. */
  private total: ReactionCounts = {};
  private toldAt = -Infinity;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly matchId: string,
    private readonly tell: (message: ReactionsMessage) => void,
    private readonly everyMs = 1_000,
  ) {}

  add(reaction: Reaction): void {
    this.here[reaction] = (this.here[reaction] ?? 0) + 1;
  }

  /** What this instance has to tell the others, or null when nobody reacted. */
  takePart(): ReactionsPart | null {
    const counts = this.here;
    if (Object.keys(counts).length === 0) return null;
    this.here = {};
    return { type: "reactions_part", matchId: this.matchId, counts };
  }

  merge({ counts }: ReactionsPart): void {
    for (const reaction of REACTIONS) {
      if (counts[reaction]) this.total[reaction] = (this.total[reaction] ?? 0) + counts[reaction];
    }
    // Parts of other instances that come before then join the same message.
    this.timer ??= setTimeout(
      () => this.tellFans(),
      Math.max(0, this.toldAt + this.everyMs - Date.now()),
    ).unref();
  }

  private tellFans(): void {
    const counts = this.total;
    this.total = {};
    this.timer = undefined;
    this.toldAt = Date.now();
    this.tell({ type: "reactions", matchId: this.matchId, counts });
  }
}
