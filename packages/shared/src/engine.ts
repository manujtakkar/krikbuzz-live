import { getPlayer, getTeam, otherTeam } from "./matches";
import {
  BALLS_PER_OVER,
  MAX_OVERS_PER_BOWLER,
  MAX_WICKETS,
  OVERS_PER_INNINGS,
  type Delivery,
  type InningsNumber,
  type InningsState,
  type MatchState,
  type OverSummary,
} from "./types";

/** Thrown when a delivery cannot legally follow the given state. */
export class IllegalDeliveryError extends Error {}

function assertLegal(condition: boolean, message: string): asserts condition {
  if (!condition) throw new IllegalDeliveryError(message);
}

// ---------------------------------------------------------------------------
// Creating state
// ---------------------------------------------------------------------------

export function createMatchState(battingFirstTeamId: string): MatchState {
  return {
    innings: [createInnings(1, battingFirstTeamId)],
    currentInnings: 1,
    target: null,
    status: "live",
    result: null,
  };
}

function createInnings(number: InningsNumber, battingTeamId: string): InningsState {
  const batting = getTeam(battingTeamId);
  const [first, second] = batting.players;
  return {
    number,
    battingTeamId,
    bowlingTeamId: otherTeam(battingTeamId).id,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    deliveries: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    batters: batting.players.map((player, index) => ({
      playerId: player.id,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      status: index < 2 ? "batting" : "yet_to_bat",
      dismissal: null,
    })),
    bowlers: [],
    strikerId: first!.id,
    nonStrikerId: second!.id,
    overs: [],
    freeHitNext: false,
    fallOfWickets: [],
    complete: false,
  };
}

// ---------------------------------------------------------------------------
// Reading state
// ---------------------------------------------------------------------------

export function currentInnings(state: MatchState): InningsState {
  return state.innings[state.currentInnings - 1]!;
}

/** The over and ball number that the next delivery must carry. Both are 1-based. */
export function nextBallPosition(innings: InningsState): { over: number; ballInOver: number } {
  const last = innings.overs.at(-1);
  if (!last || last.complete) return { over: (last?.over ?? 0) + 1, ballInOver: 1 };
  return { over: last.over, ballInOver: last.legalBalls + 1 };
}

/**
 * True once the first ball of an over, legal or not, has been bowled.
 * Overs in a finished innings also count as started, because nobody can predict them any more.
 */
export function hasOverStarted(state: MatchState, inningsNumber: InningsNumber, over: number): boolean {
  if (state.status === "complete" || inningsNumber < state.currentInnings) return true;
  if (inningsNumber > state.currentInnings) return false;
  return over <= (currentInnings(state).overs.at(-1)?.over ?? 0);
}

// ---------------------------------------------------------------------------
// Applying a ball
// ---------------------------------------------------------------------------

/** The single source of truth. Returns the state after `ball` and never changes its input. */
export function applyBall(state: MatchState, ball: Delivery): MatchState {
  assertLegal(state.status === "live", "The match is over");
  const before = currentInnings(state);
  validateDelivery(before, ball);

  const innings = copyInnings(before);
  const isWide = ball.extraType === "wide";
  const isNoBall = ball.extraType === "noball";
  const isLegal = !isWide && !isNoBall;
  const totalRuns = ball.batRuns + ball.extraRuns;
  // Byes and leg-byes are the only runs the bowler does not pay for.
  const bowlerRuns = ball.batRuns + (isLegal ? 0 : ball.extraRuns);

  innings.runs += totalRuns;
  innings.deliveries += 1;
  if (isLegal) innings.legalBalls += 1;
  if (isWide) innings.extras.wides += ball.extraRuns;
  if (isNoBall) innings.extras.noBalls += ball.extraRuns;
  if (ball.extraType === "bye") innings.extras.byes += ball.extraRuns;
  if (ball.extraType === "legbye") innings.extras.legByes += ball.extraRuns;

  const striker = innings.batters.find((card) => card.playerId === ball.strikerId)!;
  striker.runs += ball.batRuns;
  if (!isWide) striker.balls += 1;
  if (ball.boundary === 4) striker.fours += 1;
  if (ball.boundary === 6) striker.sixes += 1;

  let bowler = innings.bowlers.find((card) => card.playerId === ball.bowlerId);
  if (!bowler) {
    bowler = {
      playerId: ball.bowlerId,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      maidens: 0,
      wides: 0,
      noBalls: 0,
    };
    innings.bowlers.push(bowler);
  }
  bowler.runs += bowlerRuns;
  if (isLegal) bowler.legalBalls += 1;
  if (isWide) bowler.wides += ball.extraRuns;
  if (isNoBall) bowler.noBalls += ball.extraRuns;
  if (ball.wicket && ball.wicket.kind !== "runout") bowler.wickets += 1;

  const over = openOver(innings, ball);
  over.runs += totalRuns;
  over.bowlerRuns += bowlerRuns;
  over.balls.push(ballLabel(ball));
  if (isLegal) over.legalBalls += 1;
  if (ball.wicket) over.wickets += 1;
  over.complete = over.legalBalls === BALLS_PER_OVER;
  if (over.complete && over.bowlerRuns === 0) bowler.maidens += 1;

  // Batters cross on every run they actually run. The one-run penalty is not run.
  const penalty = isLegal ? 0 : 1;
  if ((totalRuns - penalty) % 2 === 1) swapStrike(innings);
  if (ball.wicket) recordWicket(innings, ball);

  innings.complete =
    innings.wickets === MAX_WICKETS ||
    innings.legalBalls === OVERS_PER_INNINGS * BALLS_PER_OVER ||
    (state.target !== null && innings.runs >= state.target);

  // After the last ball of an innings, nobody comes in to bat.
  if (ball.wicket && !innings.complete) sendInNextBatter(innings, ball.wicket.playerOutId);
  if (over.complete) swapStrike(innings);

  // A free hit survives a wide, because the batter has not had a fair ball yet.
  innings.freeHitNext = isNoBall || (isWide && ball.freeHit);

  return finishInnings(state, innings);
}

function copyInnings(innings: InningsState): InningsState {
  return {
    ...innings,
    extras: { ...innings.extras },
    batters: innings.batters.map((card) => ({ ...card })),
    bowlers: innings.bowlers.map((card) => ({ ...card })),
    overs: innings.overs.map((over) => ({ ...over, balls: [...over.balls] })),
    fallOfWickets: [...innings.fallOfWickets],
  };
}

function openOver(innings: InningsState, ball: Delivery): OverSummary {
  const last = innings.overs.at(-1);
  if (last && !last.complete) return last;
  const over: OverSummary = {
    over: ball.over,
    bowlerId: ball.bowlerId,
    runs: 0,
    bowlerRuns: 0,
    wickets: 0,
    legalBalls: 0,
    balls: [],
    complete: false,
  };
  innings.overs.push(over);
  return over;
}

function swapStrike(innings: InningsState): void {
  [innings.strikerId, innings.nonStrikerId] = [innings.nonStrikerId, innings.strikerId];
}

function recordWicket(innings: InningsState, ball: Delivery): void {
  const { kind, playerOutId, fielderId } = ball.wicket!;
  innings.wickets += 1;
  innings.fallOfWickets.push({
    wicket: innings.wickets,
    runs: innings.runs,
    legalBalls: innings.legalBalls,
    playerId: playerOutId,
  });
  const out = innings.batters.find((card) => card.playerId === playerOutId)!;
  out.status = "out";
  out.dismissal = { kind, bowlerId: ball.bowlerId, ...(fielderId ? { fielderId } : {}) };
}

/** The next batter takes the end that was left empty. */
function sendInNextBatter(innings: InningsState, playerOutId: string): void {
  const next = innings.batters.find((card) => card.status === "yet_to_bat")!;
  next.status = "batting";
  if (innings.strikerId === playerOutId) innings.strikerId = next.playerId;
  else innings.nonStrikerId = next.playerId;
}

/** Puts the updated innings back, and starts the chase or ends the match when it is complete. */
function finishInnings(state: MatchState, innings: InningsState): MatchState {
  if (innings.number === 1) {
    if (!innings.complete) return { ...state, innings: [innings] };
    return {
      ...state,
      innings: [innings, createInnings(2, innings.bowlingTeamId)],
      currentInnings: 2,
      target: innings.runs + 1,
    };
  }
  const first = state.innings[0]!;
  if (!innings.complete) return { ...state, innings: [first, innings] };
  return {
    ...state,
    innings: [first, innings],
    status: "complete",
    result: matchResult(first, innings),
  };
}

function matchResult(first: InningsState, chase: InningsState): NonNullable<MatchState["result"]> {
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (chase.runs > first.runs) {
    const winner = getTeam(chase.battingTeamId);
    return {
      winnerTeamId: winner.id,
      text: `${winner.name} won by ${plural(MAX_WICKETS - chase.wickets, "wicket")}`,
    };
  }
  if (chase.runs === first.runs) return { winnerTeamId: null, text: "Match tied" };
  const winner = getTeam(first.battingTeamId);
  return { winnerTeamId: winner.id, text: `${winner.name} won by ${plural(first.runs - chase.runs, "run")}` };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateDelivery(innings: InningsState, ball: Delivery): void {
  const expected = nextBallPosition(innings);
  assertLegal(ball.innings === innings.number, `Expected innings ${innings.number}`);
  assertLegal(
    ball.over === expected.over && ball.ballInOver === expected.ballInOver,
    `Expected ball ${expected.over}.${expected.ballInOver}`,
  );
  assertLegal(ball.strikerId === innings.strikerId, "The wrong batter is on strike");
  assertLegal(ball.nonStrikerId === innings.nonStrikerId, "The wrong batter is at the other end");
  assertLegal(ball.freeHit === innings.freeHitNext, "The free hit flag does not match the last ball");
  validateBowler(innings, ball);
  validateRuns(ball);
  if (ball.wicket) validateWicket(ball);
}

function validateBowler(innings: InningsState, ball: Delivery): void {
  const inTeam = getTeam(innings.bowlingTeamId).players.some((player) => player.id === ball.bowlerId);
  assertLegal(inTeam, "The bowler is not in the bowling team");
  const last = innings.overs.at(-1);
  if (last && !last.complete) {
    assertLegal(ball.bowlerId === last.bowlerId, "The bowler cannot change in the middle of an over");
    return;
  }
  assertLegal(ball.bowlerId !== last?.bowlerId, "A bowler cannot bowl consecutive overs");
  const bowled = innings.bowlers.find((card) => card.playerId === ball.bowlerId)?.legalBalls ?? 0;
  assertLegal(bowled < MAX_OVERS_PER_BOWLER * BALLS_PER_OVER, "A bowler cannot bowl more than four overs");
}

function validateRuns(ball: Delivery): void {
  const whole = (value: number, max: number) => Number.isInteger(value) && value >= 0 && value <= max;
  assertLegal(whole(ball.batRuns, 6) && whole(ball.extraRuns, 7), "Runs are out of range");
  assertLegal(ball.boundary === null || ball.boundary === ball.batRuns, "Boundary runs do not match");
  if (ball.extraType === null) assertLegal(ball.extraRuns === 0, "Extra runs need an extra type");
  else assertLegal(ball.extraRuns >= 1, "An extra is worth at least one run");
  if (ball.extraType === "noball") assertLegal(ball.extraRuns === 1, "A no-ball adds exactly one extra");
  else if (ball.extraType !== null) assertLegal(ball.batRuns === 0, "Only a no-ball can also have bat runs");
}

function validateWicket(ball: Delivery): void {
  const { kind, playerOutId } = ball.wicket!;
  if (kind === "runout") {
    const atCrease = playerOutId === ball.strikerId || playerOutId === ball.nonStrikerId;
    assertLegal(atCrease, "Only a batter at the crease can be run out");
    return;
  }
  assertLegal(ball.extraType !== "noball", "Only a run out is possible on a no-ball");
  assertLegal(!ball.freeHit, "Only a run out is possible on a free hit");
  if (ball.extraType === "wide") {
    assertLegal(
      kind === "stumped" && ball.extraRuns === 1,
      "Only a stumping or run out is possible on a wide",
    );
  } else {
    assertLegal(ball.batRuns + ball.extraRuns === 0, "No runs count when the striker is dismissed");
  }
  assertLegal(playerOutId === ball.strikerId, "Only the striker can be out this way");
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/** 75 legal balls → "12.3". */
export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Over 13, ball 3 → "12.3", the way cricket names a single ball. */
export function formatBallNumber(ball: Pick<Delivery, "over" | "ballInOver">): string {
  return `${ball.over - 1}.${ball.ballInOver}`;
}

/** Runs per over. 0 when no legal ball has been bowled. Also used for a bowler's economy. */
export function runRate(runs: number, legalBalls: number): number {
  return legalBalls === 0 ? 0 : runs / (legalBalls / BALLS_PER_OVER);
}

export function strikeRate(runs: number, balls: number): number {
  return balls === 0 ? 0 : (runs / balls) * 100;
}

export function totalExtras(innings: InningsState): number {
  const { wides, noBalls, byes, legByes } = innings.extras;
  return wides + noBalls + byes + legByes;
}

/** Runs and balls left in the chase, or null when no chase is on. */
export function chaseEquation(state: MatchState): { runs: number; balls: number; rate: number } | null {
  if (state.target === null || state.status === "complete") return null;
  const innings = currentInnings(state);
  const runs = Math.max(0, state.target - innings.runs);
  const balls = OVERS_PER_INNINGS * BALLS_PER_OVER - innings.legalBalls;
  return { runs, balls, rate: runRate(runs, balls) };
}

/** Short label for the over strip: ".", "4", "W", "1W" (run out after a single), "2wd", "5nb", "1lb". */
export function ballLabel(
  ball: Pick<Delivery, "batRuns" | "extraRuns" | "extraType"> & { wicket: unknown },
): string {
  const suffix = { wide: "wd", noball: "nb", bye: "b", legbye: "lb" };
  const total = ball.batRuns + ball.extraRuns;
  const runs = ball.extraType ? `${total}${suffix[ball.extraType]}` : total === 0 ? "." : String(total);
  if (!ball.wicket) return runs;
  return total === 0 ? "W" : `${runs}W`;
}

/** "c Tolani b Devrukh", "run out (Katrak)", or "not out". */
export function describeDismissal(card: InningsState["batters"][number]): string {
  if (card.status === "yet_to_bat") return "yet to bat";
  if (!card.dismissal) return "not out";
  const { kind, bowlerId, fielderId } = card.dismissal;
  const bowler = getPlayer(bowlerId).shortName;
  const fielder = fielderId ? getPlayer(fielderId).shortName : null;
  switch (kind) {
    case "bowled":
      return `b ${bowler}`;
    case "lbw":
      return `lbw b ${bowler}`;
    case "caught":
      return fielderId === bowlerId ? `c & b ${bowler}` : `c ${fielder ?? "sub"} b ${bowler}`;
    case "stumped":
      return `st ${fielder ?? "keeper"} b ${bowler}`;
    case "runout":
      return fielder ? `run out (${fielder})` : "run out";
  }
}
