import { findMatch, type BallMessage, type ForcedOutcome } from "@krikbuzz/shared";

/** Names a ball by its place and the score after it, which is the same in every round of a match. */
export const placeOf = ({ innings, ballNumber, score }: BallMessage): string =>
  [innings, ballNumber, score.runs, score.wickets].join("-");

/** The page that changes this ball. */
export function whatIfPath(ball: BallMessage, outcome: ForcedOutcome | null = null): string {
  const round = findMatch(ball.matchId)?.record ? null : String(ball.round);
  const query = new URLSearchParams({
    ...(round && { round }),
    ball: placeOf(ball),
    ...(outcome && { was: outcome }),
  });
  return `/what-if/${ball.matchId}?${query}`;
}
