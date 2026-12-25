import {
  applyBall,
  chooseShotFor,
  createMatchState,
  describeBall,
  getTeam,
  imagineBall,
  imagineEnding,
  scenesOf,
  type BallMessage,
  type BowlingPlan,
  type Film,
  type ForcedOutcome,
  type MatchState,
  type Scene,
  type Shot,
} from "@krikbuzz/shared";
import { HIT_AT, planPlay, SLOW_MOTION } from "../lib/ground";

/**
 * Where a few famous balls went, as every report of the match says. For all other balls of real matches the
 * record has no direction, so these pages draw one that fits the result, and say so.
 */
const FAMOUS: Record<string, Shot> = {
  "ind-sa-2024 2 19.1 W": { stroke: "loft", zone: "long off" },
  "ind-pak-2022 2 18.5 6": { stroke: "loft", zone: "long on" },
  "ind-pak-2022 2 18.6 6": { stroke: "flick", zone: "fine leg" },
};

export function withPath(ball: BallMessage): BallMessage {
  if (ball.shot || ball.extraType === "wide") return ball;
  const known = FAMOUS[`${ball.matchId} ${ball.innings} ${ball.ballNumber} ${ball.label}`];
  return { ...ball, shot: known ?? chooseShotFor(ball, ball.battingTeamId, ball.seq) };
}

export const openFilm = (film: Film): Scene[] =>
  scenesOf({ ...film, balls: film.balls.map(withPath) }, createMatchState(film.battingFirstTeamId));

/** Imagined balls get numbers of their own, so that none is taken for a real one. */
let lastSeq = 1_000_000;

function imagined(before: MatchState, delivery: ReturnType<typeof imagineBall>, matchId: string): Scene {
  const after = applyBall(before, delivery);
  return { before, after, ball: describeBall(delivery, after, { matchId, seq: ++lastSeq, round: 1 }) };
}

/** The same moment, bowler and batter, with another result. */
export function changeBall(scene: Scene, outcome: ForcedOutcome, plan: BowlingPlan): Scene {
  const ball = imagineBall(scene.before, scene.ball.seq, plan, outcome);
  return imagined(scene.before, ball, scene.ball.matchId);
}

export function playOn(from: Scene, seed: number, plan: BowlingPlan): Scene[] {
  let state = from.after;
  return imagineEnding(state, seed, plan).map((ball) => {
    const scene = imagined(state, ball, from.ball.matchId);
    state = scene.after;
    return scene;
  });
}

/** Half a match would take minutes, so this keeps the big moments and the last over. */
export function shorten(scenes: Scene[], count: number): Scene[] {
  if (scenes.length <= count) return scenes;
  const weight = ({ ball }: Scene) => (ball.wicket ? 2 : ball.boundary === 6 ? 1.5 : ball.boundary ? 1 : 0);
  const end = scenes.slice(-6);
  const big = scenes
    .slice(0, -6)
    .sort((a, b) => weight(b) - weight(a) || b.ball.seq - a.ball.seq)
    .slice(0, count - 6)
    .sort((a, b) => a.ball.seq - b.ball.seq);
  return [...big, ...end];
}

/** How long to stay with a ball before the next one. */
export function lengthOf(ball: BallMessage, isSlow: boolean): number {
  const { endsAt, moment } = planPlay(ball);
  if (isSlow) return HIT_AT + (endsAt - HIT_AT + 250) / SLOW_MOTION + 1_500;
  return Math.max(2_100, endsAt + (moment ? 1_500 : 700));
}

/** What an admin of the match would have to press for the ball that really came. */
export function outcomeOf(ball: BallMessage): ForcedOutcome | null {
  if (ball.wicket) return "wicket";
  if (ball.extraType === "wide") return "wide";
  if (ball.extraType) return null;
  return String(ball.batRuns) as ForcedOutcome;
}

/** "South Africa needed 16 from 6 balls" or "India were 34 for 2 after 4.3 overs". */
export function situation({ before, ball }: Scene): string {
  const innings = before.innings[ball.innings - 1]!;
  const team = getTeam(innings.battingTeamId).name;
  if (before.target === null) {
    const { over, ballInOver } = ball;
    return `${team} were ${innings.runs} for ${innings.wickets} after ${over - 1}.${ballInOver - 1} overs`;
  }
  const balls = 120 - innings.legalBalls;
  return `${team} needed ${before.target - innings.runs} from ${balls} ${balls === 1 ? "ball" : "balls"}, with ${10 - innings.wickets} wickets left`;
}
