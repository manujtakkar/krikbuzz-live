import {
  applyBall,
  ballLabel,
  currentInnings,
  formatBallNumber,
  formatOvers,
  nextBallPosition,
} from "./engine";
import { findMatch, getPlayer, getTeam } from "./matches";
import type { BallMessage } from "./messages";
import { createRng, type Rng } from "./random";
import { nextDelivery, type ForcedOutcome } from "./simulator";
import {
  BALLS_PER_OVER,
  MAX_OVERS_PER_BOWLER,
  MAX_WICKETS,
  OVERS_PER_INNINGS,
  type Delivery,
  type MatchState,
} from "./types";
import { asInRealMatches, oddsOfOneBall, realWinChance, winChance } from "./winChance";

/** A whole match, from the first ball to the last: `GET /api/matches/:id/film`. */
export interface Film {
  matchId: string;
  battingFirstTeamId: string;
  balls: BallMessage[];
}

/** One ball of a film with the score before and after it. */
export interface Scene {
  ball: BallMessage;
  before: MatchState;
  after: MatchState;
}

/** The match goes through the same `applyBall` as when it was live. */
export function scenesOf(film: Film, start: MatchState): Scene[] {
  let state = start;
  return film.balls.map((ball) => {
    const before = state;
    state = applyBall(state, ball);
    return { ball, before, after: state };
  });
}

/** The chance of the side that bats first. A real match gets the correction that real matches taught us. */
export const chanceIn = (matchId: string, state: MatchState): number =>
  findMatch(matchId)?.record ? realWinChance(state) : winChance(state);

/** Everything a page shows about a ball. `after` is the state with this ball counted. */
export function describeBall(
  delivery: Delivery,
  after: MatchState,
  where: { matchId: string; seq: number; round: number },
): BallMessage {
  const innings = after.innings[delivery.innings - 1]!;
  const { wicket } = delivery;
  return {
    ...delivery,
    ...where,
    type: "ball",
    ts: 0,
    battingTeamId: innings.battingTeamId,
    ballNumber: formatBallNumber(delivery),
    runs: delivery.batRuns + delivery.extraRuns,
    label: ballLabel(delivery),
    batter: getPlayer(delivery.strikerId).name,
    nonStriker: getPlayer(delivery.nonStrikerId).name,
    bowler: getPlayer(delivery.bowlerId).name,
    playerOut: wicket ? getPlayer(wicket.playerOutId).name : null,
    fielder: wicket?.fielderId ? getPlayer(wicket.fielderId).name : null,
    score: {
      runs: innings.runs,
      wickets: innings.wickets,
      legalBalls: innings.legalBalls,
      overs: formatOvers(innings.legalBalls),
    },
    commentary: null,
    commentarySource: null,
    commentaryHi: null,
    commentaryHiSource: null,
  };
}

/** Who bowled each over, by innings and over. */
export type BowlingPlan = Map<string, string>;
const overKey = (innings: number, over: number) => `${innings}.${over}`;
export const bowlingPlanOf = (balls: Delivery[]): BowlingPlan =>
  new Map(balls.map((ball) => [overKey(ball.innings, ball.over), ball.bowlerId]));

/**
 * An imagined ball. The bowler is the one who really bowled this over. When the match goes on for longer
 * than it really did, somebody who bowled in it and has an over left takes the ball.
 */
export function imagineBall(
  state: MatchState,
  seed: number,
  plan: BowlingPlan,
  outcome?: ForcedOutcome,
): Delivery {
  return nextDelivery(state, seed, outcome, bowlerFor(state, plan));
}

function bowlerFor(state: MatchState, plan: BowlingPlan): string | undefined {
  const innings = currentInnings(state);
  const last = innings.overs.at(-1);
  if (last && !last.complete) return last.bowlerId;
  const { over } = nextBallPosition(innings);
  const planned = plan.get(overKey(innings.number, over));
  const mayBowl = (id: string) =>
    id !== last?.bowlerId &&
    (innings.bowlers.find((card) => card.playerId === id)?.legalBalls ?? 0) <
      MAX_OVERS_PER_BOWLER * BALLS_PER_OVER;
  if (planned && mayBowl(planned)) return planned;
  const team = new Set(getTeam(innings.bowlingTeamId).players.map((player) => player.id));
  // Undefined leaves the choice to the simulator, which always finds somebody.
  return [...new Set(plan.values())].reverse().find((id) => team.has(id) && mayBowl(id));
}

/** Plays from this state to the end of the match. The same seed always gives the same ending. */
export function imagineEnding(state: MatchState, seed: number, plan: BowlingPlan): Delivery[] {
  const balls: Delivery[] = [];
  for (let now = state; now.status === "live";) {
    const ball = imagineBall(now, seed, plan);
    balls.push(ball);
    now = applyBall(now, ball);
  }
  return balls;
}

export interface Endings {
  count: number;
  /** The chance of the side that bats first, from 0 to 1. A tie counts as half a win. */
  chance: number;
  /** Shares of all endings. They fit `chance`, and add up to 1. */
  first: number;
  tie: number;
  second: number;
  /** The share of endings where the last ball of the match decided it. */
  lastBall: number;
}

/**
 * Plays the rest of the match many times, with the odds of the simulator, and counts how it ends. Only the
 * score is played, not the players, so ten thousand endings take a moment even on a phone.
 */
export function playEndings(matchId: string, state: MatchState, count = 10_000, seed = 1): Endings {
  const { result } = state;
  const [one, two] = state.innings;
  let [wins, ties, close] = [0, 0, 0];
  if (result) {
    const isFirst = result.winnerTeamId === one!.battingTeamId;
    [wins, ties] = result.winnerTeamId === null ? [0, count] : [isFirst ? count : 0, 0];
  } else {
    const rng = createRng(seed);
    for (let index = 0; index < count; index++) {
      const total = two ? one!.runs : playInnings(one!, Infinity, rng).runs;
      const chase = playInnings(two ?? { runs: 0, wickets: 0, legalBalls: 0 }, total + 1, rng);
      if (chase.runs === total) ties += 1;
      else if (chase.runs < total) wins += 1;
      if (chase.isLastBall) close += 1;
    }
  }
  const plain = (wins + ties / 2) / count;
  const chance = findMatch(matchId)?.record && !result ? asInRealMatches(plain, state) : plain;
  // The correction moves the wins. A tie stays as likely as it was, as far as there is room for it.
  const tie = Math.min(ties / count, 2 * chance, 2 * (1 - chance));
  return {
    count,
    chance,
    first: chance - tie / 2,
    tie,
    second: 1 - chance - tie / 2,
    lastBall: close / count,
  };
}

interface Score {
  runs: number;
  wickets: number;
  legalBalls: number;
}

const BALLS = OVERS_PER_INNINGS * BALLS_PER_OVER;

function playInnings(from: Score, target: number, rng: Rng): { runs: number; isLastBall: boolean } {
  let { runs, wickets, legalBalls } = from;
  let isOpen = false;
  while (runs < target && wickets < MAX_WICKETS && legalBalls < BALLS) {
    // Before the last ball, one hit can still win it, and it has not been won yet.
    if (legalBalls === BALLS - 1) isOpen = target - runs <= 6;
    const { wicket, steps } = oddsAt(legalBalls, MAX_WICKETS - wickets <= 3);
    let roll = rng() - wicket;
    if (roll < 0) {
      wickets += 1;
      legalBalls += 1;
      continue;
    }
    let step = steps[0]!;
    for (step of steps) {
      roll -= step.chance;
      if (roll < 0) break;
    }
    runs += step.runs;
    if (step.isLegal) legalBalls += 1;
  }
  return { runs, isLastBall: isOpen };
}

interface Odds {
  wicket: number;
  steps: { runs: number; isLegal: boolean; chance: number }[];
}
const oddsCache = new Map<number, Odds>();

function oddsAt(legalBalls: number, isTailender: boolean): Odds {
  const over = Math.floor(legalBalls / BALLS_PER_OVER) + 1;
  const key = over * 2 + Number(isTailender);
  let odds = oddsCache.get(key);
  if (!odds) {
    const { wicket, legal, illegal } = oddsOfOneBall(over, isTailender);
    const steps = [legal, illegal].flatMap((list, index) =>
      list.map((chance, runs) => ({ runs, isLegal: index === 0, chance })),
    );
    odds = {
      wicket,
      steps: steps.filter(({ chance }) => chance > 0).sort((a, b) => b.chance - a.chance),
    };
    oddsCache.set(key, odds);
  }
  return odds;
}

/** How much a ball moved the win chance of the side that bats first, from -1 to 1. */
export const swingOf = (matchId: string, { before, after }: Scene): number =>
  chanceIn(matchId, after) - chanceIn(matchId, before);

/** The balls that moved the win chance most, in the order in which they were bowled. */
export function turningPoints(matchId: string, scenes: Scene[], count: number): Scene[] {
  return [...scenes]
    .sort((a, b) => Math.abs(swingOf(matchId, b)) - Math.abs(swingOf(matchId, a)))
    .slice(0, count)
    .sort((a, b) => a.ball.seq - b.ball.seq);
}

/**
 * What to show of a match in a minute: wickets, boundaries and the last ball, by how much they mattered.
 * They come from all parts of the match, or a big total would only show its first overs.
 */
export function highlightsOf(matchId: string, scenes: Scene[], count: number): Scene[] {
  const last = scenes.at(-1);
  if (!last) return [];
  const worth = (scene: Scene) =>
    Math.abs(swingOf(matchId, scene)) + (scene.ball.wicket ? 0.05 : scene.ball.boundary === 6 ? 0.02 : 0);
  const chosen = [last];
  const perPart = new Map<number, number>();
  const moments = scenes.filter((scene) => scene !== last && (scene.ball.wicket || scene.ball.boundary));
  for (const scene of moments.sort((a, b) => worth(b) - worth(a))) {
    if (chosen.length >= count) break;
    const part = scene.ball.innings * 2 + Number(scene.ball.over > OVERS_PER_INNINGS / 2);
    const taken = perPart.get(part) ?? 0;
    if (taken >= Math.ceil(count / 2)) continue;
    perPart.set(part, taken + 1);
    chosen.push(scene);
  }
  return chosen.sort((a, b) => a.ball.seq - b.ball.seq);
}

export interface Impact {
  playerId: string;
  teamId: string;
  /** By how much this player raised the win chance of the own side, from -1 to 1. */
  share: number;
}

/**
 * Who helped their side most. A ball that lifts the batting side counts for the batter and against the
 * bowler, and the other way round. Best first. Fielders are not counted, because the record has only some.
 */
export function impactsOf(matchId: string, scenes: Scene[]): Impact[] {
  const sums = new Map<string, Impact>();
  const add = (playerId: string, teamId: string, share: number) => {
    const sum = sums.get(playerId) ?? { playerId, teamId, share: 0 };
    sum.share += share;
    sums.set(playerId, sum);
  };
  for (const scene of scenes) {
    const { ball, before } = scene;
    const innings = currentInnings(before);
    const forBatting = swingOf(matchId, scene) * (ball.innings === 1 ? 1 : -1);
    // A run out is the work of a fielder, and nobody bats well by getting byes.
    if (ball.wicket?.kind !== "runout") add(ball.bowlerId, innings.bowlingTeamId, -forBatting);
    const batter = ball.wicket?.playerOutId ?? ball.strikerId;
    if (ball.extraType === null || ball.extraType === "noball" || ball.wicket) {
      add(batter, innings.battingTeamId, forBatting);
    }
  }
  return [...sums.values()].sort((a, b) => b.share - a.share);
}

/** The best of the winning side, or of both after a tie. */
export function bestPlayer(matchId: string, scenes: Scene[]): Impact | null {
  const winner = scenes.at(-1)?.after.result?.winnerTeamId;
  return impactsOf(matchId, scenes).find(({ teamId }) => !winner || teamId === winner) ?? null;
}
