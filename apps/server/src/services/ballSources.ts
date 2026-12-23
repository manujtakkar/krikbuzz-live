import {
  createMatchState,
  findMatch,
  MATCH_SCRIPTS,
  nextDelivery,
  scriptForRound,
  type Delivery,
  type ForcedOutcome,
  type MatchState,
} from "@krikbuzz/shared";
import indiaNewZealand2026 from "../data/ind-nz-2026.json";
import indiaPakistan2022 from "../data/ind-pak-2022.json";
import indiaSouthAfrica2024 from "../data/ind-sa-2024.json";
import { firstState, nextRecordedBall, type Recording } from "./recordings";

/**
 * Where the balls of a match come from. Nothing else on the server knows the difference, so a paid
 * live feed would be one more of these.
 */
export interface BallSource {
  /** How many rounds are different. After the last one, the first is played again. */
  rounds: number;
  /** How long the final score stays before the next round starts. */
  restMs: number;
  firstState(round: number): MatchState;
  /** The ball that follows this state. An admin may choose what happens on it. */
  nextBall(state: MatchState, round: number, outcome?: ForcedOutcome): Delivery;
}

/** The demo match: plays the four seeded scripts. It is always live, so it never rests. */
const simulator: BallSource = {
  rounds: MATCH_SCRIPTS.length,
  restMs: 0,
  firstState: (round) => createMatchState(scriptForRound(round).battingFirstTeamId),
  nextBall: (state, round, outcome) => nextDelivery(state, scriptForRound(round).seed, outcome),
};

/** The real matches. Each has one round only, because they always went the same way. */
const replays = new Map(
  Object.entries({
    "ind-sa-2024": indiaSouthAfrica2024,
    "ind-pak-2022": indiaPakistan2022,
    "ind-nz-2026": indiaNewZealand2026,
  }).map(([matchId, data]): [string, BallSource] => {
    const { teams } = findMatch(matchId)!;
    const recording = data as Recording;
    return [
      matchId,
      {
        rounds: 1,
        restMs: 30_000,
        firstState: () => firstState(recording, teams),
        nextBall: (state) => nextRecordedBall(recording, state),
      },
    ];
  }),
);

export const sourceOf = (matchId: string): BallSource => replays.get(matchId) ?? simulator;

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
