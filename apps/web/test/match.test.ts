import { describe, expect, it } from "vitest";
import {
  applyBall,
  createMatchState,
  DEMO_MATCH,
  MATCHES,
  nextDelivery,
  pathOf,
  type MatchState,
} from "@krikbuzz/shared";
import { matchAt } from "../src/lib/currentMatch";
import { atTheCrease, partnerships, teamColor } from "../src/lib/match";

describe("the match of a page", () => {
  it("is found by its address, with or without a slash at the end", () => {
    expect(matchAt("/")).toBe(DEMO_MATCH);
    for (const match of MATCHES) {
      expect(matchAt(pathOf(match.id))).toBe(match);
      expect(matchAt(`${pathOf(match.id)}/`.replace("//", "/"))).toBe(match);
    }
  });

  it("is missing at any other address", () => {
    for (const path of ["/m/unknown", "/m/", "/m/demo", "/m", "/proof", "/ind-sa-2024"]) {
      expect(matchAt(path), path).toBeNull();
    }
  });
});

describe("the colours of the teams", () => {
  it("are orange and blue in every match, and blue for India", () => {
    for (const { teams, record } of MATCHES) {
      expect(teams.map((team) => teamColor(team.id))).toEqual(["#ff8a3d", "#4cc3ff"]);
      if (record) expect(teams[1].name).toBe("India");
    }
  });
});

describe("who bats together", () => {
  function* play(seed: number) {
    let state: MatchState = createMatchState("ind");
    while (state.status === "live") {
      const ball = nextDelivery(state, seed);
      const before = state;
      state = applyBall(state, ball);
      yield { before, ball, state, innings: state.innings[ball.innings - 1]! };
    }
  }

  it("adds up to the score, and the pair is the one that faced each ball", () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const { ball, innings } of play(seed)) {
        const all = partnerships(innings);
        expect(all.reduce((sum, { runs }) => sum + runs, 0)).toBe(innings.runs);
        expect(all.reduce((sum, { balls }) => sum + balls, 0)).toBe(innings.legalBalls);
        // A wicket ends the partnership of this ball, and a new one begins without a run.
        const facing = ball.wicket ? all[innings.wickets - 1]! : all.at(-1)!;
        expect([...facing.pair].sort()).toEqual([ball.strikerId, ball.nonStrikerId].sort());
      }
    }
  });

  it("knows who gets ready for the next ball, and never guesses the bowler of a new over", () => {
    let before: ReturnType<typeof atTheCrease> = null;
    let known = 0;
    for (const { ball, state } of play(7)) {
      if (before) expect(before.strikerId).toBe(ball.strikerId);
      if (before?.bowlerId) {
        expect(before.bowlerId).toBe(ball.bowlerId);
        known += 1;
      }
      before = atTheCrease(state, ball);
    }
    expect(known).toBeGreaterThan(150);
  });
});
