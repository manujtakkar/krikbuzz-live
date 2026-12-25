import { applyBall, createMatchState, currentInnings, getTeam, nextBallPosition } from "../src";
import type { Delivery, MatchState } from "../src";

/** A dot ball that is legal in the given state, with any fields replaced. */
export function delivery(state: MatchState, changes: Partial<Delivery> = {}): Delivery {
  const innings = currentInnings(state);
  const position = nextBallPosition(innings);
  return {
    innings: innings.number,
    ...position,
    strikerId: innings.strikerId,
    nonStrikerId: innings.nonStrikerId,
    bowlerId: pickBowler(state),
    batRuns: 0,
    boundary: null,
    extraType: null,
    extraRuns: 0,
    freeHit: innings.freeHitNext,
    wicket: null,
    shot: null,
    ...changes,
  };
}

/** Rotates players 6 to 11, so nobody bowls twice in a row or more than four overs. */
function pickBowler(state: MatchState): string {
  const innings = currentInnings(state);
  const { over } = nextBallPosition(innings);
  return getTeam(innings.bowlingTeamId).players[5 + ((over - 1) % 6)]!.id;
}

/** Starts a match and plays one delivery per argument. */
export function play(...changes: Partial<Delivery>[]): MatchState {
  return playFrom(createMatchState("aus"), ...changes);
}

export function playFrom(state: MatchState, ...changes: Partial<Delivery>[]): MatchState {
  return changes.reduce((current, change) => applyBall(current, delivery(current, change)), state);
}

export const dots = (count: number): Partial<Delivery>[] => Array.from({ length: count }, () => ({}));
