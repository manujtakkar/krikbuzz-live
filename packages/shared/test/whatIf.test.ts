import { describe, expect, it } from "vitest";
import {
  applyBall,
  bestPlayer,
  bowlingPlanOf,
  createMatchState,
  describeBall,
  highlightsOf,
  imagineBall,
  imagineEnding,
  impactsOf,
  nextDelivery,
  playEndings,
  scenesOf,
  scriptForRound,
  swingOf,
  turningPoints,
  winChance,
  type BallMessage,
  type Film,
  type MatchState,
} from "../src";

/** The demo match as a film. */
function film(round = 1): { film: Film; start: MatchState } {
  const { seed, battingFirstTeamId } = scriptForRound(round);
  const start = createMatchState(battingFirstTeamId);
  const balls: BallMessage[] = [];
  for (let state = start; state.status === "live";) {
    const ball = nextDelivery(state, seed);
    state = applyBall(state, ball);
    balls.push(describeBall(ball, state, { matchId: "demo", seq: balls.length + 1, round }));
  }
  return { film: { matchId: "demo", battingFirstTeamId, balls }, start };
}
const demo = film();
const scenes = scenesOf(demo.film, demo.start);
const plan = bowlingPlanOf(demo.film.balls);

describe("playing a match on", () => {
  it("counts endings that agree with the exact table, at every stage", () => {
    for (const { after } of scenes.filter((_, index) => index % 23 === 0)) {
      expect(playEndings("demo", after).chance).toBeCloseTo(winChance(after), 1);
    }
  });

  it("gives shares that add up to one, and is certain once the match is over", () => {
    const { first, tie, second, chance } = playEndings("demo", scenes[200]!.after);
    expect(first + tie + second).toBeCloseTo(1);
    expect(first + tie / 2).toBeCloseTo(chance);
    const last = scenes.at(-1)!.after;
    const expected = last.result!.winnerTeamId === last.innings[0]!.battingTeamId ? 1 : 0;
    expect(playEndings("demo", last)).toMatchObject({ chance: expected, tie: 0 });
  });

  it("reaches a legal end from any changed ball, and the same one for the same seed", () => {
    for (const [index, { before }] of scenes.entries()) {
      if (index % 11 !== 0) continue;
      for (const outcome of ["6", "wicket", "wide", "0"] as const) {
        const changed = applyBall(before, imagineBall(before, 5, plan, outcome));
        const ending = imagineEnding(changed, 5, plan);
        expect(ending.reduce(applyBall, changed).status).toBe("complete");
        if (index === 0) expect(imagineEnding(changed, 5, plan)).toEqual(ending);
      }
    }
  });

  it("keeps the bowler who really bowled the over", () => {
    const { before, ball } = scenes[30]!;
    expect(imagineBall(before, 9, plan, "6")).toMatchObject({
      bowlerId: ball.bowlerId,
      strikerId: ball.strikerId,
      batRuns: 6,
    });
  });
});

describe("what mattered", () => {
  it("finds the balls that moved the chance most, in order", () => {
    const turns = turningPoints("demo", scenes, 5);
    expect(turns.map(({ ball }) => ball.seq)).toEqual(
      turns.map(({ ball }) => ball.seq).toSorted((a, b) => a - b),
    );
    const least = Math.min(...turns.map((scene) => Math.abs(swingOf("demo", scene))));
    const others = scenes.filter((scene) => !turns.includes(scene));
    expect(others.every((scene) => Math.abs(swingOf("demo", scene)) <= least)).toBe(true);
  });

  it("shows only big moments and the last ball as highlights", () => {
    const clips = highlightsOf("demo", scenes, 8);
    expect(clips).toHaveLength(8);
    expect(clips.at(-1)).toBe(scenes.at(-1));
    for (const { ball } of clips.slice(0, -1)) expect(ball.wicket ?? ball.boundary).toBeTruthy();
  });

  it("names a best player of the winning side", () => {
    const winner = scenes.at(-1)!.after.result!.winnerTeamId;
    const best = bestPlayer("demo", scenes)!;
    expect(best.teamId).toBe(winner);
    const same = impactsOf("demo", scenes).filter((each) => each.teamId === winner);
    expect(best.share).toBe(Math.max(...same.map((each) => each.share)));
  });
});
