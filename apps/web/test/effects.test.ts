import { describe, expect, it } from "vitest";
import { createRng, DIRECTIONS } from "@krikbuzz/shared";
import type { Effect, Scene } from "../src/effects/draw";
import { glassBreak, IMPACTS, planGlass } from "../src/effects/glass";
import { highlight } from "../src/effects/highlight";
import { HIT_AT } from "../src/lib/ground";

const WORD = { text: "SIX", color: "#ffcf5c" };

function sceneOf(width: number, height: number): Scene {
  return {
    stage: { x: 0, y: 0, width, height },
    word: { x: width / 2, y: height / 2, size: 100 },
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
        return { addColorStop: () => {} };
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

describe("the glass break", () => {
  it("draws all eight directions on every screen, and is over before the next ball", () => {
    for (const scene of Object.values(SCENES)) {
      for (const direction of DIRECTIONS) {
        const effect = glassBreak(scene, direction, WORD, 7);
        expect(playAll(effect).words).toContain("SIX");
        expect(HIT_AT + effect.duration).toBeLessThan(2_000);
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
