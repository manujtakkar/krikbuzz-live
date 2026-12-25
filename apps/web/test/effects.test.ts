import { describe, expect, it } from "vitest";
import { createRng, DIRECTIONS, scorePrediction, type Prediction } from "@krikbuzz/shared";
import { sidesOf, turnCard } from "../src/effects/card";
import type { Effect, Scene } from "../src/effects/draw";
import { glassBreak, IMPACTS, planGlass } from "../src/effects/glass";
import { FloatingEmojis } from "../src/effects/emojis";
import { highlight } from "../src/effects/highlight";
import { planStumps, stumpsShatter } from "../src/effects/stumps";
import { HIT_AT } from "../src/lib/ground";
import { loudness, withoutMine } from "../src/lib/reactions";

const WORD = { text: "SIX", color: "#ffcf5c" };

function sceneOf(width: number, height: number): Scene {
  return {
    stage: { x: 0, y: 0, width, height },
    word: { x: width / 2, y: height / 2, size: 100, maxWidth: 80 },
    bat: { x: width / 2, y: height * 0.6 },
  };
}
const SCENES = { phone: sceneOf(360, 640), desktop: sceneOf(1440, 900), scoreboard: sceneOf(360, 190) };

/** Stands in for the canvas. It fails on a number that a real canvas would ignore without a word. */
function paper() {
  const calls: string[] = [];
  const words: string[] = [];
  /** Every call and every setting with its values, so two pictures can be compared. */
  const log: string[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      target[name] ??
      ((...values: unknown[]) => {
        calls.push(name);
        log.push(`${name}(${values})`);
        if (name === "fillText") words.push(String(values[0]));
        for (const value of values.flat()) {
          if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${name}(${values})`);
        }
        return { addColorStop: () => {}, width: 120 };
      }),
    set: (target, name: string, value) => {
      log.push(`${name} = ${value}`);
      target[name] = value;
      return true;
    },
  });
  return { context: context as unknown as CanvasRenderingContext2D, calls, words, log };
}

/** Draws a whole effect at 60 frames per second. */
function playAll(effect: Effect) {
  const { context, calls, words } = paper();
  for (let time = 0; time < effect.duration; time += 1000 / 60) effect.draw(context, time);
  expect(calls.filter((name) => name === "save")).toHaveLength(
    calls.filter((name) => name === "restore").length,
  );
  return { calls, words };
}

/** When the bat meets the next ball of the demo match. */
const NEXT_HIT = 2_500 + HIT_AT;

describe("the glass break", () => {
  it("draws all eight directions on every screen, and is over before the next ball", () => {
    for (const scene of Object.values(SCENES)) {
      for (const direction of DIRECTIONS) {
        const effect = glassBreak(scene, direction, WORD, 7);
        expect(playAll(effect).words).toContain("SIX");
        // It starts at the end of a flight of 1,630 ms, and the next ball meets the bat at 2,880 ms.
        expect(1_630 + effect.duration).toBeLessThan(NEXT_HIT);
      }
    }
  });

  it("hits the side of the screen that the ball went to, with the off side on the left as on the ground", () => {
    const side = (x: number) => (x < 0.4 ? "left" : x > 0.6 ? "right" : "middle");
    expect(Object.fromEntries(DIRECTIONS.map((each) => [each, side(IMPACTS[each].x)]))).toEqual({
      straight: "middle",
      "long-off": "left",
      cover: "left",
      point: "left",
      "third man": "left",
      "fine leg": "right",
      "square leg": "right",
      "long-on": "right",
    });
    // Behind the bat is up, in front of it is down.
    expect(IMPACTS["third man"].y).toBeLessThan(IMPACTS.point.y);
    expect(IMPACTS.point.y).toBeLessThan(IMPACTS.cover.y);
    expect(IMPACTS.cover.y).toBeLessThan(IMPACTS["long-off"].y);
  });

  it("breaks the same way for the same ball, so every fan sees the same cracks", () => {
    expect(planGlass(500, createRng(41))).toEqual(planGlass(500, createRng(41)));
    expect(planGlass(500, createRng(41))).not.toEqual(planGlass(500, createRng(42)));
  });

  it("drops the pieces at the impact and holds the ones far away", () => {
    const pieces = planGlass(500, createRng(3));
    const falls = (each: (typeof pieces)[number]) => each.fallsAt !== null;
    const near = pieces.filter((each) => Math.hypot(each.middle.x, each.middle.y) < 40);
    const far = pieces.filter((each) => Math.hypot(each.middle.x, each.middle.y) > 400);
    expect(near.length).toBeGreaterThan(5);
    expect(near.every(falls)).toBe(true);
    expect(far.length).toBeGreaterThan(5);
    expect(far.some(falls)).toBe(false);
  });
});

describe("the shattering stumps", () => {
  it("draws on every screen, jolts once at the hit, and is over before the next ball", () => {
    for (const scene of Object.values(SCENES)) {
      const effect = stumpsShatter(scene, { text: "OUT", color: "#ff9a8d" }, 7);
      expect(playAll(effect).words).toContain("OUT");
      expect(1_290 + effect.duration).toBeLessThan(NEXT_HIT);
      expect(effect.joltsAt).toBeGreaterThan(0);
      expect(effect.joltsAt).toBeLessThan(effect.duration);
    }
  });

  it("cuts three whole stumps into pieces that fit together", () => {
    const bits = planStumps(createRng(5));
    const pieces = bits.filter((bit) => bit.kind === "stump");
    const columns = Map.groupBy(pieces, (bit) => bit.middle.x);
    expect(columns.size).toBe(3);
    for (const column of columns.values()) {
      const edges = column.map(({ middle, corners }) => corners.map(({ x, y }) => [x, middle.y + y]));
      const ys = edges.flat().map(([, y]) => y!);
      expect(Math.min(...ys)).toBe(-1);
      expect(Math.max(...ys)).toBeCloseTo(0);
      // The last corners of a piece are the first corners of the one below it.
      edges.slice(1).forEach((below, index) => {
        const above = edges[index]!.slice(-4).reverse();
        above.forEach(([x, y], corner) => {
          expect(below[corner]![0]).toBeCloseTo(x!);
          expect(below[corner]![1]).toBeCloseTo(y!);
        });
      });
    }
    expect(bits.filter((bit) => bit.kind === "bail")).toHaveLength(2);
  });
});

describe("the floating emojis", () => {
  const BOX = { x: 0, y: 100, width: 360, height: 220 };
  /** How many of each are on the canvas at one moment. */
  function drawnAt(emojis: FloatingEmojis, time: number) {
    const { context, words } = paper();
    emojis.draw(context, time);
    return words;
  }

  it("shows never more than 25 at a time, however wild the crowd is", () => {
    const emojis = new FloatingEmojis(BOX, 28, 25, createRng(1));
    let most = 0;
    for (let time = 0; time < 10_000; time += 50) {
      if (time % 1_000 === 0) emojis.addCrowd({ fire: 4_000, clap: 1_000 }, time);
      if (time % 200 === 0) emojis.addMine("heartbreak", { x: 50, y: 300 }, time);
      most = Math.max(most, drawnAt(emojis, time).length);
    }
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(25);
  });

  it("shows each reaction of a small crowd once, for less than 2 seconds", () => {
    const emojis = new FloatingEmojis(BOX, 28, 25, createRng(1));
    emojis.addCrowd({ fire: 2, clap: 1 }, 0);
    expect(emojis.duration).toBeLessThan(2_000);
    expect(drawnAt(emojis, 700)).toHaveLength(3);
    expect(drawnAt(emojis, emojis.duration)).toHaveLength(0);
    // Nothing to show is no effect at all.
    const none = new FloatingEmojis(BOX, 28, 25, createRng(1));
    none.addCrowd({ fire: 0 }, 0);
    expect(none.duration).toBe(0);
  });

  it("keeps the mix of a crowd that is too big to show", () => {
    const seen: string[] = [];
    for (const seed of Array.from({ length: 60 }, (_, index) => index)) {
      const emojis = new FloatingEmojis(BOX, 28, 25, createRng(seed));
      emojis.addCrowd({ fire: 900, heartbreak: 100 }, 0);
      seen.push(...drawnAt(emojis, 500));
    }
    const share = seen.filter((each) => each === "🔥").length / seen.length;
    expect(share).toBeGreaterThan(0.82);
    expect(share).toBeLessThan(0.98);
  });

  it("does not show my own taps a second time when the total comes", () => {
    expect(withoutMine({ fire: 5, clap: 1 }, { fire: 2, clap: 1 })).toEqual({ fire: 3, clap: 0 });
    // Taps that the server ignored must not hide the others.
    expect(withoutMine({ fire: 1 }, { fire: 9, heartbreak: 1 })).toEqual({ fire: 0 });
  });

  it("measures the noise against the size of the crowd", () => {
    expect(loudness({}, 50)).toBe(0);
    expect(loudness({ fire: 1 }, 100)).toBeCloseTo(0.1);
    expect(loudness({ fire: 10, clap: 15 }, 100)).toBeCloseTo(0.5);
    expect(loudness({ fire: 5 }, 1)).toBe(1);
    expect(loudness({ fire: 5 }, 0)).toBe(1);
  });
});

describe("the card of a prediction", () => {
  const PLACES = {
    big: { stage: SCENES.phone.stage, card: { x: 60, y: 220, width: 240, height: 144 } },
    small: { stage: SCENES.scoreboard.stage, card: { x: 8, y: 140, width: 344, height: 40 } },
  };
  /** A call of 6-10 for over 7, which went for this many runs. */
  const called = (actualRuns: number): Prediction => ({
    id: "a",
    round: 1,
    innings: 1,
    over: 7,
    bucket: "6-10",
    status: "settled",
    points: scorePrediction("6-10", actualRuns),
    actualRuns,
    createdAt: "",
  });
  const cardFor = (runs: number, place = PLACES.big, isStill = false) => {
    const mine = called(runs);
    const options = { isExact: mine.points === 10, isStill, seed: 7 };
    return turnCard(place, sidesOf(mine, { now: 2, before: 5 }), options);
  };
  const at = (effect: Effect, time: number) => {
    const { context, words, calls, log } = paper();
    effect.draw(context, time);
    return { words, log, pieces: calls.filter((name) => name === "fillRect").length };
  };

  it("shows my call first, and then the runs, the band, the points and my new rank", () => {
    for (const place of Object.values(PLACES)) {
      const card = cardFor(9, place);
      expect(at(card, 300).words.toSorted()).toEqual(["6–10", "Over 7", "Your call"]);
      for (const time of [700, 1_200, 1_700]) {
        expect(at(card, time).words.toSorted()).toEqual(["+10 points", "9 runs (6–10)", "Rank 5 → 2"]);
      }
      expect(playAll(card).words).toContain("+10 points");
      expect(card.duration).toBeLessThan(2_000);
    }
  });

  it("throws confetti for ten points only", () => {
    const most = (runs: number, isStill = false) =>
      Math.max(
        ...[650, 800, 1_200, 1_700].map((time) => at(cardFor(runs, PLACES.big, isStill), time).pieces),
      );
    expect(called(9).points).toBe(10);
    expect(most(9)).toBe(90);
    expect(called(12).points).toBe(3);
    expect(most(12)).toBe(0);
    expect(most(3)).toBe(0);
    // Not while my call is still in front, and never for people who want less motion.
    expect(at(cardFor(9), 300).pieces).toBe(0);
    expect(most(9, true)).toBe(0);
  });

  it("stands still with the result for people who want less motion", () => {
    const card = cardFor(9, PLACES.small, true);
    expect(at(card, 0).words).toContain("+10 points");
    for (const time of [16, 500, card.duration - 1]) expect(at(card, time).log).toEqual(at(card, 0).log);
  });

  it("says something true for every result and rank", () => {
    const back = (runs: number, now: number | null, before: number | null) =>
      sidesOf(called(runs), { now, before })[1].texts;
    expect(back(12, 4, 4)).toEqual(["12 runs (11+)", "+3 points", "Rank 4"]);
    expect(back(0, 9, null)).toEqual(["0 runs (0–5)", "+3 points", "Rank 9"]);
    expect(back(1, null, null)[0]).toBe("1 run (0–5)");
    expect(back(1, null, null)[2]).toBe("Over 7");
    const missed = { ...called(3), bucket: "11+" as const, points: 0 };
    expect(sidesOf(missed, { now: 6, before: 5 })[1].texts).toEqual([
      "3 runs (0–5)",
      "No points",
      "Rank 5 → 6",
    ]);
  });
});

describe("the highlight for less motion", () => {
  it("draws exactly the same picture from start to end", () => {
    const effect = highlight(SCENES.scoreboard, WORD);
    const at = (time: number) => {
      const { context, log } = paper();
      effect.draw(context, time);
      return log;
    };
    expect(at(0).length).toBeGreaterThan(5);
    for (const time of [16, 200, 800, effect.duration - 1]) expect(at(time)).toEqual(at(0));
    expect(effect.duration).toBeLessThan(2_000);
  });
});
