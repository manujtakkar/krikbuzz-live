import { describe, expect, it } from "vitest";
import type { BallMessage, Shot } from "@krikbuzz/shared";
import { FIELDERS, planPlay, project, shareDrawn, type Place } from "../src/lib/ground";
import { script } from "./script";

/** All four scripted matches, so every kind of ball is drawn at least once. */
const { balls } = script(964);
const fromMiddle = ({ x, z }: Place) => Math.hypot(x, z);
const endOf = (ball: BallMessage) => planPlay(ball).steps.at(-1)!.place;
const isHit = (ball: BallMessage) => ball.shot?.zone != null;

describe("the ground", () => {
  it("draws every scripted ball in order, and is done before the next ball is due", () => {
    for (const ball of balls) {
      const { steps, endsAt } = planPlay(ball);
      const times = steps.map((step) => step.at);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(endsAt).toBeLessThan(2_000);
      for (const { place } of steps) {
        const { x, y } = project(place);
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
        expect(place.h).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("sends fours to the rope, sixes over it, and nothing else that far", () => {
    for (const ball of balls.filter(isHit)) {
      const distance = fromMiddle(endOf(ball));
      if (ball.boundary === 6) expect(distance).toBeGreaterThan(1.15);
      else if (ball.boundary === 4) expect(distance).toBeGreaterThan(1);
      else expect(distance).toBeLessThan(1);
    }
    const heights = (boundary: 4 | 6) =>
      balls
        .filter((ball) => isHit(ball) && ball.boundary === boundary)
        .map((ball) => Math.max(...planPlay(ball).line.map((step) => step.place.h)));
    expect(Math.min(...heights(6))).toBeGreaterThan(0.5);
    expect(Math.max(...heights(4))).toBeLessThan(0.1);
  });

  it("puts the off side on the left, as seen from behind the bowler", () => {
    const at = (zone: NonNullable<Shot["zone"]>) => {
      const ball = balls.find((each) => each.shot?.zone === zone)!;
      return project(endOf(ball)).x;
    };
    for (const zone of ["cover", "point", "third man", "long off"] as const)
      expect(at(zone)).toBeLessThan(200);
    for (const zone of ["midwicket", "square leg", "fine leg", "long on"] as const) {
      expect(at(zone)).toBeGreaterThan(200);
    }
  });

  it("names the moment, sends the right fielder, and lets the batters run", () => {
    expect(FIELDERS).toHaveLength(8);
    for (const ball of balls) {
      const { moment, fielder, runs } = planPlay(ball);
      if (ball.wicket) expect(moment).toBe("out");
      else if (ball.boundary === 6) expect(moment).toBe("six");
      else if (ball.boundary === 4) expect(moment).toBe("four");
      if (ball.boundary) expect([fielder, runs]).toEqual([null, 0]);
      else if (isHit(ball)) expect(fielder).toBe(ball.shot!.zone);
      expect(runs).toBeLessThanOrEqual(3);
    }
    const single = balls.find((ball) => ball.batRuns === 1 && !ball.extraType && !ball.wicket)!;
    expect(planPlay(single).runs).toBe(1);
  });

  it("draws no path that nobody recorded, but shows all the rest", () => {
    let untracked = 0;
    for (const ball of balls) {
      const tracked = planPlay(ball);
      const play = planPlay({ ...ball, shot: null });
      const end = play.steps.at(-1)!.place;
      expect(play).toMatchObject({ line: [], fielder: null, runs: tracked.runs, moment: tracked.moment });
      // It is seen up to the bat. After that only at the stumps, or with the keeper behind them.
      expect(Math.abs(end.x)).toBeLessThan(0.1);
      expect(end.z).toBeLessThan(0.5);
      expect(play.endsAt).toBeLessThan(2_000);
      if (!play.isTracked) untracked++;
      const isSure = ball.extraType === "wide" || /bowled|lbw|stumped/.test(ball.wicket?.kind ?? "");
      expect(play.isTracked).toBe(isSure);
      expect(tracked.isTracked).toBe(true);
    }
    expect(untracked).toBeGreaterThan(800);
  });

  it("keeps the line level with the ball", () => {
    const shares = shareDrawn(planPlay(balls.find((ball) => ball.boundary === 4)!).line);
    expect(shares[0]).toBe(0);
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
  });
});
