import { describe, expect, it } from "vitest";
import { applyBall, createMatchState, nextDelivery, winChance, type MatchState } from "../src";

/** Plays a whole match and returns the state before every ball, with the final state last. */
function playMatch(seed: number): MatchState[] {
  const states = [createMatchState(seed % 2 === 0 ? "lcl" : "hbh")];
  while (states.at(-1)!.status !== "complete") {
    const state = states.at(-1)!;
    states.push(applyBall(state, nextDelivery(state, seed)));
  }
  return states;
}

const MATCHES = Array.from({ length: 400 }, (_, index) => playMatch(1_000 + index));

describe("win chance", () => {
  it("is about even before the first ball, and certain after the last", () => {
    for (const states of MATCHES.slice(0, 20)) {
      expect(winChance(states[0]!)).toBeGreaterThan(0.35);
      expect(winChance(states[0]!)).toBeLessThan(0.65);
      const { result, innings } = states.at(-1)!;
      const expected =
        result!.winnerTeamId === null ? 0.5 : Number(result!.winnerTeamId === innings[0]!.battingTeamId);
      expect(winChance(states.at(-1)!)).toBe(expected);
    }
  });

  it("goes up for the batting side with a six, and down with a wicket", () => {
    for (const states of MATCHES.slice(0, 20)) {
      for (const state of states.filter((_, index) => index % 25 === 3 && index < states.length - 1)) {
        const isFirst = state.currentInnings === 1;
        const forBatting = (each: MatchState) => (isFirst ? winChance(each) : 1 - winChance(each));
        const after = (outcome: "6" | "bowled") => applyBall(state, nextDelivery({ ...state }, 1, outcome));
        expect(forBatting(after("6"))).toBeGreaterThanOrEqual(forBatting(state));
        if (!state.innings.at(-1)!.freeHitNext) {
          expect(forBatting(after("bowled"))).toBeLessThanOrEqual(forBatting(state));
        }
      }
    }
  });

  it("is right about as often as it says, over 400 played matches", () => {
    // Everything the meter called "60 to 80 percent" should have come true about 70 percent of the time.
    const bands = Array.from({ length: 5 }, () => ({ said: 0, happened: 0, count: 0 }));
    for (const states of MATCHES) {
      const final = winChance(states.at(-1)!);
      for (let ball = 30; ball < states.length - 1; ball += 40) {
        const said = winChance(states[ball]!);
        const band = bands[Math.min(4, Math.floor(said * 5))]!;
        band.said += said;
        band.happened += final;
        band.count += 1;
      }
    }
    for (const { said, happened, count } of bands) {
      expect(count).toBeGreaterThan(100);
      expect(Math.abs(said - happened) / count).toBeLessThan(0.07);
    }
  });
});
