import { describe, expect, it } from "vitest";
import {
  applyBall,
  createMatchState,
  currentInnings,
  formatOvers,
  hasOverStarted,
  runRate,
  type BatterCard,
  type Delivery,
  type MatchState,
} from "../src";
import { delivery, dots, play, playFrom } from "./helpers";

const innings1 = (state: MatchState) => state.innings[0]!;
const batter = (state: MatchState, id: string): BatterCard =>
  currentInnings(state).batters.find((card) => card.playerId === id)!;
const bowler = (state: MatchState, id: string) =>
  currentInnings(state).bowlers.find((card) => card.playerId === id)!;

const wide: Partial<Delivery> = { extraType: "wide", extraRuns: 1 };
const noBall: Partial<Delivery> = { extraType: "noball", extraRuns: 1 };
const four: Partial<Delivery> = { batRuns: 4, boundary: 4 };
const six: Partial<Delivery> = { batRuns: 6, boundary: 6 };
const bowled = (state: MatchState): Partial<Delivery> => ({
  wicket: { kind: "bowled", playerOutId: currentInnings(state).strikerId },
});

describe("runs", () => {
  it("credits the batter, the bowler and the team", () => {
    const state = play({ batRuns: 2 }, four, six);
    expect(innings1(state)).toMatchObject({ runs: 12, wickets: 0, legalBalls: 3 });
    expect(batter(state, "aus-1")).toMatchObject({ runs: 12, balls: 3, fours: 1, sixes: 1 });
    expect(bowler(state, "ind-6")).toMatchObject({ runs: 12, legalBalls: 3, wickets: 0 });
  });

  it("does not count four runs that were run as a boundary", () => {
    expect(batter(play({ batRuns: 4 }), "aus-1")).toMatchObject({ runs: 4, fours: 0 });
  });

  it("never changes the state it was given", () => {
    const before = play({ batRuns: 1 });
    const copy = JSON.parse(JSON.stringify(before));
    applyBall(before, delivery(before, four));
    expect(before).toEqual(copy);
  });
});

describe("extras", () => {
  it("scores a wide without using a legal ball or a ball faced", () => {
    const state = play(wide);
    expect(innings1(state)).toMatchObject({ runs: 1, legalBalls: 0, deliveries: 1 });
    expect(innings1(state).extras.wides).toBe(1);
    expect(batter(state, "aus-1")).toMatchObject({ runs: 0, balls: 0 });
    expect(bowler(state, "ind-6")).toMatchObject({ runs: 1, legalBalls: 0, wides: 1 });
  });

  it("scores a no-ball plus bat runs, and makes the next ball a free hit", () => {
    const state = play({ ...noBall, ...four });
    expect(innings1(state)).toMatchObject({ runs: 5, legalBalls: 0, freeHitNext: true });
    expect(innings1(state).extras.noBalls).toBe(1);
    expect(batter(state, "aus-1")).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(bowler(state, "ind-6")).toMatchObject({ runs: 5, noBalls: 1 });
  });

  it("keeps the free hit after a wide, and ends it after a legal ball", () => {
    const afterWide = play(noBall, wide);
    expect(innings1(afterWide).freeHitNext).toBe(true);
    expect(innings1(playFrom(afterWide, {})).freeHitNext).toBe(false);
  });

  it("does not charge byes or leg-byes to the bowler or batter", () => {
    const state = play({ extraType: "bye", extraRuns: 2 }, { extraType: "legbye", extraRuns: 4 });
    expect(innings1(state)).toMatchObject({ runs: 6, legalBalls: 2 });
    expect(innings1(state).extras).toEqual({ wides: 0, noBalls: 0, byes: 2, legByes: 4 });
    expect(batter(state, "aus-1")).toMatchObject({ runs: 0, balls: 2 });
    expect(bowler(state, "ind-6")).toMatchObject({ runs: 0, legalBalls: 2 });
  });
});

describe("wickets", () => {
  it.each(["bowled", "caught", "lbw", "stumped"] as const)("credits a %s wicket to the bowler", (kind) => {
    const state = play({ wicket: { kind, playerOutId: "aus-1", fielderId: "ind-3" } });
    expect(innings1(state)).toMatchObject({
      runs: 0,
      wickets: 1,
      strikerId: "aus-3",
      nonStrikerId: "aus-2",
    });
    expect(batter(state, "aus-1")).toMatchObject({
      status: "out",
      dismissal: { kind, bowlerId: "ind-6" },
    });
    expect(bowler(state, "ind-6").wickets).toBe(1);
    expect(innings1(state).fallOfWickets).toEqual([{ wicket: 1, runs: 0, legalBalls: 1, playerId: "aus-1" }]);
  });

  it("does not credit a run out to the bowler, and counts the completed runs", () => {
    const state = play({
      batRuns: 1,
      wicket: { kind: "runout", playerOutId: "aus-2", fielderId: "ind-4" },
    });
    expect(innings1(state)).toMatchObject({ runs: 1, wickets: 1 });
    expect(bowler(state, "ind-6").wickets).toBe(0);
    // They crossed for one, so the non-striker was out at the striker's end.
    expect(innings1(state)).toMatchObject({ strikerId: "aus-3", nonStrikerId: "aus-1" });
  });

  it("allows a stumping off a wide", () => {
    const state = play({
      ...wide,
      wicket: { kind: "stumped", playerOutId: "aus-1", fielderId: "ind-3" },
    });
    expect(innings1(state)).toMatchObject({ runs: 1, wickets: 1, legalBalls: 0 });
  });

  it("only allows a run out on a no-ball or free hit", () => {
    const runOut: Partial<Delivery> = {
      wicket: { kind: "runout", playerOutId: "aus-1", fielderId: "ind-4" },
    };
    const freeHit = play(noBall);
    expect(() => play({ ...noBall, ...bowled(createMatchState("aus")) })).toThrow(/no-ball/);
    expect(() => playFrom(freeHit, bowled(freeHit))).toThrow(/free hit/);
    expect(innings1(playFrom(freeHit, runOut)).wickets).toBe(1);
  });

  it("only allows a stumping or run out on a wide", () => {
    expect(() => play({ ...wide, ...bowled(createMatchState("aus")) })).toThrow(/wide/);
  });
});

describe("strike rotation", () => {
  const striker = (state: MatchState) => currentInnings(state).strikerId;

  it("swaps on odd runs only", () => {
    expect(striker(play({ batRuns: 1 }))).toBe("aus-2");
    expect(striker(play({ batRuns: 2 }))).toBe("aus-1");
    expect(striker(play({ batRuns: 3 }))).toBe("aus-2");
  });

  it("swaps on odd byes and on runs run off a wide, not on the penalty", () => {
    expect(striker(play({ extraType: "bye", extraRuns: 1 }))).toBe("aus-2");
    expect(striker(play({ extraType: "legbye", extraRuns: 3 }))).toBe("aus-2");
    expect(striker(play(wide))).toBe("aus-1");
    expect(striker(play({ extraType: "wide", extraRuns: 2 }))).toBe("aus-2");
    expect(striker(play(noBall))).toBe("aus-1");
    expect(striker(play({ ...noBall, batRuns: 1 }))).toBe("aus-2");
  });

  it("swaps at the end of the over", () => {
    expect(striker(play(...dots(6)))).toBe("aus-2");
    // A single off the last ball swaps twice, so the same batter keeps the strike.
    expect(striker(play(...dots(5), { batRuns: 1 }))).toBe("aus-1");
  });

  it("puts the new batter at the other end when a wicket ends the over", () => {
    const state = play(...dots(5), { wicket: { kind: "bowled", playerOutId: "aus-1" } });
    expect(currentInnings(state)).toMatchObject({ strikerId: "aus-2", nonStrikerId: "aus-3" });
  });

  it("sends nobody in when the wicket falls on the last ball of the innings", () => {
    const before = play(...dots(119));
    const [innings] = playFrom(before, bowled(before)).innings;
    expect(innings).toMatchObject({ complete: true, wickets: 1 });
    expect(
      innings!.batters
        .map((card) => card.status)
        .slice(0, 4)
        .sort(),
    ).toEqual(["batting", "out", "yet_to_bat", "yet_to_bat"]);
  });
});

describe("overs", () => {
  it("formats legal balls as overs", () => {
    expect([0, 5, 6, 75, 120].map(formatOvers)).toEqual(["0.0", "0.5", "1.0", "12.3", "20.0"]);
  });

  it("computes the run rate, which is 0 before a legal ball", () => {
    expect(runRate(10, 0)).toBe(0);
    expect(runRate(50, 30)).toBe(10);
    const state = play(wide);
    expect(runRate(innings1(state).runs, innings1(state).legalBalls)).toBe(0);
  });

  it("needs six legal balls to finish an over", () => {
    const state = play(wide, ...dots(5), noBall);
    expect(innings1(state).overs[0]).toMatchObject({ legalBalls: 5, complete: false, runs: 2 });
    const done = playFrom(state, {});
    expect(innings1(done).overs[0]).toMatchObject({
      legalBalls: 6,
      complete: true,
      balls: ["1wd", ".", ".", ".", ".", ".", "1nb", "."],
    });
  });

  it("counts a maiden despite byes, but not despite a wide", () => {
    expect(bowler(play(...dots(5), { extraType: "bye", extraRuns: 4 }), "ind-6").maidens).toBe(1);
    expect(bowler(play(wide, ...dots(6)), "ind-6").maidens).toBe(0);
  });

  it("rejects a bowler who bowled the last over, changes mid-over, or has bowled four", () => {
    const afterOne = play(...dots(6));
    expect(() => playFrom(afterOne, { bowlerId: "ind-6" })).toThrow(/consecutive/);
    expect(() => playFrom(play({}), { bowlerId: "ind-7" })).toThrow(/middle of an over/);
    // With six bowlers in rotation, player 6 has bowled overs 1, 7, 13 and 19.
    const afterNineteen = play(...dots(19 * 6));
    expect(bowler(afterNineteen, "ind-6").legalBalls).toBe(24);
    const withoutLast = playFrom(play(...dots(18 * 6)), ...dots(6));
    expect(() => playFrom(withoutLast, { bowlerId: "ind-6" })).toThrow();
    const alternate = createAlternating(8);
    expect(() => playFrom(alternate, { bowlerId: "ind-6" })).toThrow(/four overs/);
  });

  it("knows which overs have started", () => {
    const fresh = createMatchState("aus");
    expect(hasOverStarted(fresh, 1, 1)).toBe(false);
    const oneBall = playFrom(fresh, wide);
    expect(hasOverStarted(oneBall, 1, 1)).toBe(true);
    expect(hasOverStarted(oneBall, 1, 2)).toBe(false);
    expect(hasOverStarted(oneBall, 2, 1)).toBe(false);
    expect(hasOverStarted(playFrom(oneBall, ...dots(6)), 1, 2)).toBe(false);
  });
});

/** Two bowlers sharing every over, which reaches the four-over limit after eight overs. */
function createAlternating(overs: number): MatchState {
  let state = createMatchState("aus");
  for (let over = 0; over < overs; over++) {
    for (let ball = 0; ball < 6; ball++) {
      state = playFrom(state, { bowlerId: over % 2 === 0 ? "ind-6" : "ind-7" });
    }
  }
  return state;
}

describe("innings and match", () => {
  const allOut = (state: MatchState): MatchState => {
    for (let wicket = 0; wicket < 10; wicket++) state = playFrom(state, bowled(state));
    return state;
  };

  it("ends the innings after 20 overs and sets the target", () => {
    const state = play({ batRuns: 6, boundary: 6 }, ...dots(119));
    expect(innings1(state)).toMatchObject({ complete: true, legalBalls: 120 });
    expect(state).toMatchObject({ currentInnings: 2, target: 7, status: "live" });
    expect(currentInnings(state)).toMatchObject({ battingTeamId: "ind", runs: 0, legalBalls: 0 });
    expect(hasOverStarted(state, 1, 20)).toBe(true);
  });

  it("ends the innings when all out", () => {
    const state = allOut(createMatchState("aus"));
    expect(innings1(state)).toMatchObject({ complete: true, wickets: 10, legalBalls: 10 });
    expect(state.currentInnings).toBe(2);
    // Overs that were never bowled count as closed.
    expect(hasOverStarted(state, 1, 15)).toBe(true);
  });

  it("ends the match as soon as the target is passed", () => {
    const chase = playFrom(allOut(play(four)), { batRuns: 2 }, { batRuns: 2 });
    expect(chase.status).toBe("live");
    const won = playFrom(chase, wide);
    expect(won).toMatchObject({
      status: "complete",
      result: { winnerTeamId: "ind", text: "India won by 10 wickets" },
    });
    expect(() => playFrom(won, {})).toThrow(/over/);
  });

  it("gives the match to the defending team by runs", () => {
    const state = allOut(allOut(play(four)));
    expect(state.result).toEqual({ winnerTeamId: "aus", text: "Australia won by 4 runs" });
  });

  it("declares a tie when the scores are level", () => {
    const state = allOut(allOut(createMatchState("aus")));
    expect(state).toMatchObject({ status: "complete", result: { winnerTeamId: null, text: "Match tied" } });
  });
});

describe("illegal deliveries", () => {
  it.each<[string, Partial<Delivery>]>([
    ["wrong striker", { strikerId: "aus-2" }],
    ["wrong over", { over: 2 }],
    ["wrong ball", { ballInOver: 2 }],
    ["bowler from the batting team", { bowlerId: "aus-6" }],
    ["bat runs on a wide", { ...wide, batRuns: 1 }],
    ["extra without a type", { extraRuns: 1 }],
    ["a no-ball without its penalty", { extraType: "noball", extraRuns: 0 }],
    ["runs scored while bowled", { batRuns: 1, wicket: { kind: "bowled", playerOutId: "aus-1" } }],
    ["a free hit that was not awarded", { freeHit: true }],
    ["a wicket for someone not batting", { wicket: { kind: "runout", playerOutId: "aus-5" } }],
  ])("rejects %s", (_name, changes) => {
    expect(() => play(changes)).toThrow();
  });
});
