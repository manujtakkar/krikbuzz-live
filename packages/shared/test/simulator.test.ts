import { describe, expect, it } from "vitest";
import {
  applyBall,
  createMatchState,
  currentInnings,
  MATCH_SCRIPTS,
  nextDelivery,
  scriptForRound,
  DEMO_TEAMS,
  getPlayer,
  getTeam,
  MATCHES,
  DIRECTIONS,
  ZONES,
  type Delivery,
  type ForcedOutcome,
  type MatchState,
  type Zone,
} from "../src";

function simulate(seed: number, battingFirst: string): { balls: Delivery[]; state: MatchState } {
  const balls: Delivery[] = [];
  let state = createMatchState(battingFirst);
  while (state.status === "live") {
    const ball = nextDelivery(state, seed);
    balls.push(ball);
    state = applyBall(state, ball);
  }
  return { balls, state };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe("200 seeded matches", () => {
  const seeds = Array.from({ length: 200 }, (_, index) => index + 1);
  const matches = seeds.map((seed) => simulate(seed, seed % 2 ? "aus" : "ind"));

  it("folding every stored ball gives exactly the running snapshot", () => {
    for (const [index, { balls, state }] of matches.entries()) {
      const stored = JSON.parse(JSON.stringify(balls)) as Delivery[];
      const folded = stored.reduce(applyBall, createMatchState(index % 2 ? "ind" : "aus"));
      expect(folded).toEqual(state);
    }
  });

  it("agrees with totals counted directly from the balls", () => {
    for (const { balls, state } of matches) {
      for (const innings of state.innings) {
        const own = balls.filter((ball) => ball.innings === innings.number);
        const legal = own.filter((ball) => ball.extraType !== "wide" && ball.extraType !== "noball");
        const { extras } = innings;
        expect(innings.runs).toBe(sum(own.map((ball) => ball.batRuns + ball.extraRuns)));
        expect(innings.wickets).toBe(own.filter((ball) => ball.wicket).length);
        expect(innings.legalBalls).toBe(legal.length);
        expect(sum(innings.overs.map((over) => over.runs))).toBe(innings.runs);
        expect(sum(innings.batters.map((card) => card.runs)) + sum(Object.values(extras))).toBe(innings.runs);
        expect(sum(innings.bowlers.map((card) => card.runs)) + extras.byes + extras.legByes).toBe(
          innings.runs,
        );
        expect(sum(innings.bowlers.map((card) => card.wickets))).toBe(
          own.filter((ball) => ball.wicket && ball.wicket.kind !== "runout").length,
        );
      }
    }
  });

  it("obeys the bowling limits and ends every match with a result", () => {
    for (const { state } of matches) {
      expect(state.result).not.toBeNull();
      for (const innings of state.innings) {
        expect(innings.complete).toBe(true);
        expect(innings.legalBalls).toBeLessThanOrEqual(120);
        expect(Math.max(...innings.bowlers.map((card) => card.legalBalls))).toBeLessThanOrEqual(24);
        const bowlers = innings.overs.map((over) => over.bowlerId);
        expect(bowlers.some((id, index) => index > 0 && id === bowlers[index - 1])).toBe(false);
      }
    }
  });

  it("produces every kind of extra and wicket", () => {
    const seen = new Set(matches.flatMap(({ balls }) => balls.flatMap((b) => [b.extraType, b.wicket?.kind])));
    for (const kind of ["wide", "noball", "bye", "legbye", "bowled", "caught", "lbw", "stumped", "runout"]) {
      expect(seen).toContain(kind);
    }
  });
});

describe("shots", () => {
  const seeds = Array.from({ length: 60 }, (_, index) => index + 1);
  const balls = seeds.flatMap((seed) => simulate(seed, "aus").balls);

  it("fit what happened on the ball", () => {
    const keepers = DEMO_TEAMS.map((team) => team.players.find((player) => player.role === "keeper")!.id);
    for (const { shot, extraType, batRuns, boundary, wicket } of balls) {
      if (extraType === "wide") expect(shot).toBeNull();
      if (batRuns > 0) expect(shot!.zone).not.toBeNull();
      if (boundary === 6) expect(["loft", "pull", "flick", "sweep"]).toContain(shot!.stroke);
      if (wicket?.kind === "bowled") expect(shot).toEqual({ stroke: "miss", zone: null });
      if (wicket?.kind === "caught") {
        const isBehind = keepers.includes(wicket.fielderId!);
        expect(shot!.stroke === "edge").toBe(isBehind);
        expect(shot!.zone === null).toBe(isBehind);
      }
    }
  });

  it("send a six, and only a six, in a direction next to the zone in the commentary", () => {
    const near: Partial<Record<Zone, string[]>> = {
      "long on": ["long-on", "straight"],
      "long off": ["long-off", "straight"],
      midwicket: ["square leg", "long-on"],
      "square leg": ["square leg", "fine leg"],
      cover: ["cover", "point"],
    };
    const sixes = balls.filter((ball) => ball.boundary === 6);
    for (const { shot, direction } of sixes) expect(near[shot!.zone!]).toContain(direction);
    expect(balls.filter((ball) => ball.direction)).toHaveLength(sixes.length);
    // Nobody lofts the ball to third man, but a ball from elsewhere may name it.
    const seen = new Set(sixes.map((ball) => ball.direction));
    expect(DIRECTIONS.filter((direction) => !seen.has(direction))).toEqual(["third man"]);
  });

  it("use every direction and stroke", () => {
    expect(new Set(balls.map((ball) => ball.shot?.zone).filter(Boolean))).toEqual(new Set(ZONES));
    expect(new Set(balls.map((ball) => ball.shot?.stroke).filter(Boolean)).size).toBe(10);
  });
});

describe("scripts", () => {
  it("still end the way they always have, because stored commentary depends on them", () => {
    const results = MATCH_SCRIPTS.map(({ seed, battingFirstTeamId }) => {
      const { balls, state } = simulate(seed, battingFirstTeamId);
      return [
        balls.length,
        ...state.innings.map((each) => `${each.runs}/${each.wickets}`),
        state.result!.text,
      ];
    });
    expect(results).toMatchInlineSnapshot(`
      [
        [
          236,
          "161/5",
          "164/8",
          "India won by 2 wickets",
        ],
        [
          234,
          "160/7",
          "161/9",
          "Australia won by 1 wicket",
        ],
        [
          249,
          "164/4",
          "162/9",
          "Australia won by 2 runs",
        ],
        [
          245,
          "167/10",
          "160/10",
          "India won by 7 runs",
        ],
      ]
    `);
  });

  it("are deterministic", () => {
    for (const { seed, battingFirstTeamId } of MATCH_SCRIPTS) {
      expect(simulate(seed, battingFirstTeamId)).toEqual(simulate(seed, battingFirstTeamId));
    }
  });

  it("loop after four rounds", () => {
    expect([1, 2, 3, 4, 5].map((round) => scriptForRound(round).seed)).toEqual([5, 50, 21, 24, 5]);
  });
});

describe("forced outcomes", () => {
  const force = (outcome: ForcedOutcome, state = createMatchState("aus")) => nextDelivery(state, 1, outcome);

  it.each(["0", "1", "2", "3", "4", "6"] as const)("%s runs", (outcome) => {
    expect(force(outcome)).toMatchObject({ batRuns: Number(outcome), extraType: null, wicket: null });
  });

  it.each(["wide", "noball", "bye", "legbye"] as const)("%s", (outcome) => {
    expect(force(outcome).extraType).toBe(outcome);
  });

  it.each(["bowled", "caught", "lbw", "stumped", "runout"] as const)("%s", (outcome) => {
    expect(force(outcome).wicket?.kind).toBe(outcome);
  });

  it("turns any dismissal on a free hit into a run out", () => {
    const freeHit = applyBall(createMatchState("aus"), force("noball"));
    expect(currentInnings(freeHit).freeHitNext).toBe(true);
    expect(force("bowled", freeHit).wicket?.kind).toBe("runout");
  });

  it("can be used on every ball of a match without breaking a rule", () => {
    const outcomes: ForcedOutcome[] = ["noball", "wicket", "wide", "4", "stumped", "1", "legbye", "runout"];
    let state = createMatchState("aus");
    for (let index = 0; state.status === "live"; index++) {
      state = applyBall(state, nextDelivery(state, 9, outcomes[index % outcomes.length]));
    }
    expect(state.result).not.toBeNull();
  });
});

it("still knows the teams of older stored balls, which play no more", () => {
  expect(getPlayer("hbh-10").name).toBe("Eshan Bhotkar");
  expect(getTeam("lcl").code).toBe("LCL");
  expect(MATCHES.flatMap((match) => match.teams.map((team) => team.id))).not.toContain("lcl");
});
