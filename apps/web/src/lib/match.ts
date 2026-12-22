import {
  currentInnings,
  hasOverStarted,
  OVERS_PER_INNINGS,
  type InningsNumber,
  type MatchState,
  type Prediction,
  type PredictionResultMessage,
  scorePrediction,
} from "@krikbuzz/shared";

/** The next over a fan can predict, or null when this match has none left. */
export function nextPredictableOver(state: MatchState): { innings: InningsNumber; over: number } | null {
  if (state.status === "complete") return null;
  const innings = currentInnings(state);
  const over = (innings.overs.at(-1)?.over ?? 0) + 1;
  if (over <= OVERS_PER_INNINGS && !hasOverStarted(state, innings.number, over)) {
    return { innings: innings.number, over };
  }
  return innings.number === 1 ? { innings: 2, over: 1 } : null;
}

/** Scores this fan's own prediction from the broadcast result, so no extra request is needed. */
export function applyResult(predictions: Prediction[], result: PredictionResultMessage): Prediction[] {
  return predictions.map((each) =>
    each.status === "pending" &&
    each.round === result.round &&
    each.innings === result.innings &&
    each.over === result.over
      ? {
          ...each,
          status: "settled",
          actualRuns: result.runs,
          points: scorePrediction(each.bucket, result.runs),
        }
      : each,
  );
}

export const timeOf = (value: number | string) =>
  new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Checked for contrast and colour blindness on our dark background. */
const TEAM_COLORS: Record<string, string> = { lcl: "#c88a1a", hbh: "#5aa3e8" };
export const teamColor = (teamId: string) => TEAM_COLORS[teamId]!;
