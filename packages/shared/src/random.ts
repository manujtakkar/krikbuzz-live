/** Returns numbers from 0 up to, but not including, 1. */
export type Rng = () => number;

/** Mulberry32: a tiny, fast generator that is good enough for a game. The same seed repeats exactly. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)]!;
}

/** Picks an item with a chance in proportion to its weight. */
export function pickWeighted<T>(items: readonly (readonly [T, number])[], rng: Rng): T {
  let roll = rng() * items.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [item, weight] of items) {
    roll -= weight;
    if (roll < 0) return item;
  }
  return items[0]![0];
}
