import {
  bucketForRuns,
  chaseEquation,
  currentInnings,
  formatOvers,
  getTeam,
  hasOverStarted,
  matchOfTeam,
  OVERS_PER_INNINGS,
  scorePrediction,
  type Bucket,
  type InningsNumber,
  type LeaderboardEntry,
  type MatchState,
  type Prediction,
  type StateMessage,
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

/**
 * Decides the waiting predictions whose over this page has seen to its end. The rules are those of the server,
 * so no fan has to ask it, and an over that ended while the phone was offline counts too.
 */
export function decide(predictions: Prediction[], { round, state }: StateMessage): Prediction[] {
  return predictions.map((each) => {
    const innings = state.innings[each.innings - 1];
    if (each.status !== "pending" || each.round !== round || !innings) return each;
    const over = innings.overs.find((one) => one.over === each.over);
    if (!over) return innings.complete ? { ...each, status: "void" } : each;
    if (!over.complete && !innings.complete) return each;
    return {
      ...each,
      status: "settled",
      actualRuns: over.runs,
      points: scorePrediction(each.bucket, over.runs),
    };
  });
}

/** What a fan has called for one over, or undefined. */
export const findPrediction = (
  predictions: Prediction[] | null,
  { round, innings, over }: Pick<Prediction, "round" | "innings" | "over">,
) => predictions?.find((each) => each.round === round && each.innings === innings && each.over === over);

/** "6-10" as people write it. */
export const bandText = (bucket: Bucket) => bucket.replace("-", "–");
export const bandOf = (runs: number) => bandText(bucketForRuns(runs));

/** Where a fan stands, and where they stood before the last over. Null when they were not on that leaderboard. */
export function ranksOf(
  { leaderboard, oldLeaderboard }: Record<"leaderboard" | "oldLeaderboard", LeaderboardEntry[] | null>,
  userId: string | undefined,
) {
  const rankIn = (entries: LeaderboardEntry[] | null) =>
    entries?.find((entry) => entry.userId === userId)?.rank ?? null;
  return { now: rankIn(leaderboard), before: rankIn(oldLeaderboard) };
}

/** How far this match has come, from 0 to 1. The sky over the stadium follows it from sunset to night. */
export function nightShare(state: MatchState): number {
  const { number, legalBalls } = currentInnings(state);
  return ((number - 1) * OVERS_PER_INNINGS * 6 + legalBalls) / (OVERS_PER_INNINGS * 12);
}

/** What the big screen in the stadium says. */
export function screenLines(state: MatchState) {
  const innings = currentInnings(state);
  const chase = chaseEquation(state);
  return {
    team: getTeam(innings.battingTeamId).code,
    // Always three plates for the runs, blank ones first, as on a real board.
    score: `${String(innings.runs).padStart(3)}/${innings.wickets}`,
    note: chase ? `Need ${chase.runs} from ${chase.balls}` : `Overs ${formatOvers(innings.legalBalls)}`,
    color: teamColor(innings.battingTeamId),
  };
}

export const timeOf = (value: number | string) =>
  new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** The first team of a match is orange and the second blue. Checked for contrast and colour blindness on our dark background. */
export const teamColor = (teamId: string) =>
  matchOfTeam(teamId).teams[0].id === teamId ? "#ff8a3d" : "#4cc3ff";
