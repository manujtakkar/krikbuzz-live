import {
  type InningsState,
  BALLS_PER_OVER,
  bucketForRuns,
  chaseEquation,
  currentInnings,
  formatOvers,
  getTeam,
  matchOfTeam,
  OVERS_PER_INNINGS,
  scorePrediction,
  type Bucket,
  type LeaderboardEntry,
  type MatchState,
  type Prediction,
  type StateMessage,
} from "@krikbuzz/shared";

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

interface Partnership {
  /** The wicket that ended it, or the one it is still batting for. */
  wicket: number;
  pair: [string, string];
  runs: number;
  balls: number;
  isUnbroken: boolean;
}

/** Who batted together, worked out from the wickets: the next in the list always comes in for the one who left. */
export function partnerships(innings: InningsState): Partnership[] {
  if (innings.legalBalls === 0 && innings.runs === 0) return [];
  const order = innings.batters.map((card) => card.playerId);
  let pair: [string, string] = [order[0]!, order[1]!];
  let next = 2;
  let from = { runs: 0, legalBalls: 0 };
  const all: Partnership[] = [];
  const add = (to: typeof from, wicket: number, isUnbroken: boolean) =>
    all.push({
      wicket,
      pair,
      runs: to.runs - from.runs,
      balls: to.legalBalls - from.legalBalls,
      isUnbroken,
    });
  for (const fall of innings.fallOfWickets) {
    add(fall, fall.wicket, false);
    from = fall;
    const replacement = order[next++];
    // After the last wicket nobody is left to come in.
    if (!replacement) return all;
    pair = pair[0] === fall.playerId ? [pair[1], replacement] : [pair[0], replacement];
  }
  add(innings, innings.wickets + 1, !innings.complete);
  return all;
}

/**
 * Who gets ready for the ball after this one. After an over nobody knows the next bowler yet, and between
 * two innings nobody knows anything.
 */
export function atTheCrease(state: MatchState, ball: { innings: number }) {
  const innings = currentInnings(state);
  if (state.result || innings.number !== ball.innings || innings.complete) return null;
  const isNewOver = innings.legalBalls % BALLS_PER_OVER === 0;
  return {
    strikerId: innings.strikerId,
    bowlerId: isNewOver ? null : (innings.overs.at(-1)?.bowlerId ?? null),
  };
}
