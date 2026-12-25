import { currentInnings, nextBallPosition } from "./engine";
import { createRng, pick, pickWeighted, type Rng } from "./random";
import { chooseDirection, chooseShot } from "./shots";
import { getTeam, otherTeam } from "./matches";
import {
  BALLS_PER_OVER,
  MAX_OVERS_PER_BOWLER,
  type Delivery,
  type ExtraType,
  type InningsState,
  type MatchState,
  type Shot,
  type Wicket,
  type WicketKind,
} from "./types";

export interface MatchScript {
  seed: number;
  battingFirstTeamId: string;
}

/**
 * Four fixed matches, played in a loop. The same seed always gives the same balls.
 * These seeds were picked because every one of them goes down to the last few balls.
 */
export const MATCH_SCRIPTS: readonly MatchScript[] = [
  { seed: 5, battingFirstTeamId: "aus" }, // India chase 162 with 2 wickets left
  { seed: 50, battingFirstTeamId: "ind" }, // Australia chase 161 with 1 wicket left
  { seed: 21, battingFirstTeamId: "aus" }, // Australia defend 164 by 2 runs
  { seed: 24, battingFirstTeamId: "ind" }, // Both sides all out, India win by 7
];

/** Round 1 plays script 1, round 5 plays it again. */
export function scriptForRound(round: number): MatchScript {
  return MATCH_SCRIPTS[(round - 1) % MATCH_SCRIPTS.length]!;
}

/** Outcomes an admin can ask for. "wicket" lets the simulator pick how. */
export const FORCED_OUTCOMES = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "6",
  "wide",
  "noball",
  "bye",
  "legbye",
  "wicket",
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "runout",
] as const;
export type ForcedOutcome = (typeof FORCED_OUTCOMES)[number];

/**
 * Computes the next ball from the state and seed alone, so a script needs no stored ball list and
 * carries on correctly after an admin forces an outcome.
 */
export function nextDelivery(
  state: MatchState,
  seed: number,
  forced?: ForcedOutcome,
  /** Who bowls, when that is known. */
  bowlerId?: string,
): Delivery {
  const innings = currentInnings(state);
  const ballSeed = Math.imul(seed, 1_000_003) + innings.number * 100_003 + innings.deliveries * 7_919;
  const rng = createRng(ballSeed);
  const position = nextBallPosition(innings);
  const base: Delivery = {
    innings: innings.number,
    ...position,
    strikerId: innings.strikerId,
    nonStrikerId: innings.nonStrikerId,
    bowlerId: bowlerId ?? chooseBowler(innings, rng),
    batRuns: 0,
    boundary: null,
    extraType: null,
    extraRuns: 0,
    freeHit: innings.freeHitNext,
    wicket: null,
    shot: null,
  };
  const ball = playOutcome(base, forced ?? chooseOutcome(innings, position.over, rng), innings, rng);
  const shot = chooseShot(ball, keeperOf(innings.bowlingTeamId), createRng(ballSeed ^ SHOT_SALT));
  if (ball.boundary !== 6 || !shot?.zone) return { ...ball, shot };
  return { ...ball, shot, direction: chooseDirection(shot.zone, createRng(ballSeed ^ DIRECTION_SALT)) };
}

/** Shots and directions have random numbers of their own, so they can never change a score. */
const SHOT_SALT = 0x5bd1e995;
const DIRECTION_SALT = 0x1b873593;

/** Undefined for a real team when we do not know who kept wicket. */
const keeperOf = (teamId: string) => getTeam(teamId).players.find((player) => player.role === "keeper")?.id;

/**
 * Six bowlers have 24 overs between them for a 20-over innings, so at least two always have an over
 * left and a legal choice always exists.
 */
function chooseBowler(innings: InningsState, rng: Rng): string {
  const last = innings.overs.at(-1);
  if (last && !last.complete) return last.bowlerId;
  const attack = getTeam(innings.bowlingTeamId).players.slice(5);
  const available = attack.filter((player) => {
    const bowled = innings.bowlers.find((card) => card.playerId === player.id)?.legalBalls ?? 0;
    return player.id !== last?.bowlerId && bowled < MAX_OVERS_PER_BOWLER * BALLS_PER_OVER;
  });
  return pick(available, rng).id;
}

/** Relative chance of each outcome by phase: powerplay, middle overs, death overs. */
const WEIGHTS: Record<"powerplay" | "middle" | "death", [ForcedOutcome, number][]> = {
  powerplay: [
    ["0", 36],
    ["1", 28],
    ["2", 6],
    ["3", 1],
    ["4", 14],
    ["6", 5],
    ["wide", 3.2],
    ["noball", 0.8],
    ["bye", 0.6],
    ["legbye", 1.4],
    ["wicket", 4],
  ],
  middle: [
    ["0", 29],
    ["1", 40],
    ["2", 8],
    ["3", 1],
    ["4", 9],
    ["6", 5],
    ["wide", 2.5],
    ["noball", 0.5],
    ["bye", 0.5],
    ["legbye", 1.5],
    ["wicket", 4.5],
  ],
  death: [
    ["0", 23],
    ["1", 31],
    ["2", 9],
    ["3", 0.7],
    ["4", 13],
    ["6", 10],
    ["wide", 3.5],
    ["noball", 1],
    ["bye", 0.6],
    ["legbye", 1.2],
    ["wicket", 8],
  ],
};

function chooseOutcome(innings: InningsState, over: number, rng: Rng): ForcedOutcome {
  const isTailender = innings.batters.findIndex((card) => card.playerId === innings.strikerId) >= 7;
  return pickWeighted(outcomeWeights(over, isTailender), rng);
}

/** The odds of one ball. Players 8 to 11 get out more and hit fewer boundaries. */
export function outcomeWeights(over: number, isTailender: boolean): [ForcedOutcome, number][] {
  const phase = over <= 6 ? "powerplay" : over <= 15 ? "middle" : "death";
  return WEIGHTS[phase].map(([outcome, weight]) => {
    if (!isTailender) return [outcome, weight];
    if (outcome === "wicket") return [outcome, weight * 2];
    return [outcome, outcome === "4" || outcome === "6" ? weight * 0.5 : weight];
  });
}

/** How many runs the extras are worth. Each number in a list is equally likely. */
export const EXTRA_RUNS = {
  noballOffTheBat: [0, 0, 1, 1, 2, 4, 6],
  bye: [1, 1, 1, 2, 4],
  legbye: [1, 1, 1, 1, 2, 4],
};
export const SINGLE_WIDE_CHANCE = 0.85;

function playOutcome(ball: Delivery, outcome: ForcedOutcome, innings: InningsState, rng: Rng): Delivery {
  const extra = (extraType: ExtraType, extraRuns: number, batRuns = 0): Delivery => ({
    ...ball,
    extraType,
    extraRuns,
    batRuns,
    boundary: batRuns === 4 ? 4 : batRuns === 6 ? 6 : null,
  });
  switch (outcome) {
    case "0":
    case "1":
    case "2":
    case "3":
      return { ...ball, batRuns: Number(outcome) };
    case "4":
      return { ...ball, batRuns: 4, boundary: 4 };
    case "6":
      return { ...ball, batRuns: 6, boundary: 6 };
    case "wide":
      return extra("wide", rng() < SINGLE_WIDE_CHANCE ? 1 : 2);
    case "noball":
      return extra("noball", 1, pick(EXTRA_RUNS.noballOffTheBat, rng));
    case "bye":
      return extra("bye", pick(EXTRA_RUNS.bye, rng));
    case "legbye":
      return extra("legbye", pick(EXTRA_RUNS.legbye, rng));
    default:
      return dismiss(ball, outcome, innings, rng);
  }
}

function dismiss(ball: Delivery, outcome: "wicket" | WicketKind, innings: InningsState, rng: Rng): Delivery {
  let kind: WicketKind = outcome === "wicket" ? chooseWicketKind(rng) : outcome;
  // A batter can only be run out on a free hit.
  if (ball.freeHit) kind = "runout";

  const fielders = getTeam(innings.bowlingTeamId).players;
  const keeperId = keeperOf(innings.bowlingTeamId);
  if (kind === "stumped" && !keeperId) kind = "caught";
  if (kind === "runout") {
    const batRuns = rng() < 0.5 ? 0 : 1;
    const playerOutId = rng() < 0.5 ? ball.strikerId : ball.nonStrikerId;
    return { ...ball, batRuns, wicket: { kind, playerOutId, fielderId: pick(fielders, rng).id } };
  }
  const wicket: Wicket = { kind, playerOutId: ball.strikerId };
  if (kind === "caught") wicket.fielderId = rng() < 0.25 && keeperId ? keeperId : pick(fielders, rng).id;
  if (kind === "stumped") wicket.fielderId = keeperId;
  return { ...ball, wicket };
}

function chooseWicketKind(rng: Rng): WicketKind {
  const roll = rng();
  if (roll < 0.55) return "caught";
  if (roll < 0.78) return "bowled";
  if (roll < 0.88) return "lbw";
  return roll < 0.93 ? "stumped" : "runout";
}

/** A stroke that fits a ball of which only the result is known. The same seed gives the same stroke. */
export function chooseShotFor(ball: Delivery, battingTeamId: string, seed: number): Shot | null {
  const rng = createRng(Math.imul(seed, 7_919) ^ SHOT_SALT);
  return chooseShot(ball, keeperOf(otherTeam(battingTeamId).id), rng);
}
