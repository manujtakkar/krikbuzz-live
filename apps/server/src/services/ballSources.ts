import {
  createMatchState,
  MATCH_SCRIPTS,
  nextDelivery,
  scriptForRound,
  type Delivery,
  type ForcedOutcome,
  type MatchState,
} from "@krikbuzz/shared";

/**
 * Where the balls of a match come from. Nothing else on the server knows the difference, so a paid
 * live feed would be one more of these.
 */
export interface BallSource {
  /** How many rounds are different. After the last one, the first is played again. */
  rounds: number;
  firstState(round: number): MatchState;
  /** The ball that follows this state. An admin may choose what happens on it. */
  nextBall(state: MatchState, round: number, outcome?: ForcedOutcome): Delivery;
}

/** Plays the four seeded scripts. */
const simulator: BallSource = {
  rounds: MATCH_SCRIPTS.length,
  firstState: (round) => createMatchState(scriptForRound(round).battingFirstTeamId),
  nextBall: (state, round, outcome) => nextDelivery(state, scriptForRound(round).seed, outcome),
};

export const sourceOf = (_matchId: string): BallSource => simulator;

/** One round of one match: a list of balls that is known in advance. */
export interface Round {
  source: BallSource;
  number: number;
}

/** Every different round, those that are being played now first. */
export function everyRound(matches: { id: string; round: number }[]): Round[] {
  const playing = matches.map(({ id, round }) => ({ source: sourceOf(id), number: round }));
  const later = playing.flatMap(({ source, number }) =>
    Array.from({ length: source.rounds - 1 }, (_, index) => ({ source, number: number + index + 1 })),
  );
  return [...playing, ...later];
}
