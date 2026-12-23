import type { Reaction, ReactionCounts } from "@krikbuzz/shared";

export const LOOKS: Record<Reaction, { emoji: string; name: string }> = {
  fire: { emoji: "🔥", name: "Fire" },
  shocked: { emoji: "😮", name: "Shocked" },
  clap: { emoji: "👏", name: "Clap" },
  heartbreak: { emoji: "💔", name: "Heartbreak" },
};

export const countAll = (counts: ReactionCounts) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/**
 * How loud the crowd is, from 0 to 1. It compares the reactions of one second with the number of fans, so a
 * small crowd can be as loud as a big one. The root lets a few hands be seen too: 1 fan in 10 gives 0.3.
 */
export const loudness = (counts: ReactionCounts, watching: number) =>
  Math.min(1, Math.sqrt(countAll(counts) / Math.max(1, watching)));

/** What the others did: my own taps are on the screen already. */
export function withoutMine(counts: ReactionCounts, mine: ReactionCounts): ReactionCounts {
  const others = Object.entries(counts).map(([reaction, count]) => [
    reaction,
    Math.max(0, count - (mine[reaction as Reaction] ?? 0)),
  ]);
  return Object.fromEntries(others) as ReactionCounts;
}
