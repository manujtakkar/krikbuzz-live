import { currentInnings } from "./engine";
import { EXTRA_RUNS, outcomeWeights, SINGLE_WIDE_CHANCE } from "./simulator";
import { BALLS_PER_OVER, MAX_WICKETS, OVERS_PER_INNINGS, type MatchState } from "./types";

const BALLS = OVERS_PER_INNINGS * BALLS_PER_OVER;
/** No innings in this game comes near this many runs. */
const MAX_RUNS = 280;

/**
 * The chance that the side batting first wins, from 0 to 1. A tie counts as half a win.
 *
 * It is worked out backwards. With no balls left the answer is known. With one ball left it is the
 * average over everything that ball can do, and so on back to the first ball. The odds of each ball
 * are the ones our simulator uses. It is an estimate: it knows the score, the wickets and the balls
 * left, but not who is batting, and it never looks at the script.
 */
export function winChance(state: MatchState): number {
  const [first, second] = state.innings;
  if (state.result) {
    if (state.result.winnerTeamId === null) return 0.5;
    return state.result.winnerTeamId === first!.battingTeamId ? 1 : 0;
  }
  const { firstInnings, chase } = (tables ??= buildTables());
  const { runs, wickets, legalBalls } = currentInnings(state);
  const row = rowOf(BALLS - legalBalls, MAX_WICKETS - wickets);
  if (!second) return firstInnings[row + Math.min(runs, MAX_RUNS)]!;
  return 1 - chase[row + Math.max(0, first!.runs + 1 - runs)]!;
}

/**
 * The same estimate for a real match. Our odds know nothing about the pitch or the form of the players,
 * so they were too sure of themselves, above all before the chase shows how good a total is. That is why
 * the estimate counts about half at first, and more with every ball of the chase.
 * `scripts/checkWinChance.ts` finds these two numbers in old matches and tests them on newer ones.
 */
export const realWinChance = (state: MatchState): number => asInRealMatches(winChance(state), state);

/** The correction itself, for a chance that was found in another way, such as by playing many endings. */
export function asInRealMatches(chance: number, state: MatchState): number {
  const chased = (state.innings[1]?.legalBalls ?? 0) / BALLS;
  const weight = 0.52 + (0.86 - 0.52) * chased;
  const forFirst = chance ** weight;
  const forSecond = (1 - chance) ** weight;
  return forFirst / (forFirst + forSecond);
}

/**
 * How many runs the first innings will probably come to, or null when that is not a question: in a chase,
 * after the innings, and before its first over is done. From the same odds as the win chance.
 */
export function expectedTotal(state: MatchState): number | null {
  const innings = currentInnings(state);
  if (innings.number !== 1 || innings.complete || innings.legalBalls < BALLS_PER_OVER) return null;
  stillToCome ??= buildStillToCome();
  return Math.round(innings.runs + stillToCome[BALLS - innings.legalBalls]![MAX_WICKETS - innings.wickets]!);
}

/** The runs still to come on average, by balls and by wickets left. */
let stillToCome: number[][] | undefined;

function buildStillToCome(): number[][] {
  const table: number[][] = [Array<number>(MAX_WICKETS + 1).fill(0)];
  for (let balls = 1; balls <= BALLS; balls++) {
    const over = Math.floor((BALLS - balls) / BALLS_PER_OVER) + 1;
    const row = [0];
    for (let wickets = 1; wickets <= MAX_WICKETS; wickets++) {
      const odds = oddsOfOneBall(over, wickets <= 3);
      const next = table[balls - 1]!;
      let runs = odds.wicket * next[wickets - 1]!;
      let sameBall = 0;
      for (let gained = 0; gained < odds.legal.length; gained++) {
        runs += odds.legal[gained]! * (gained + next[wickets]!) + odds.illegal[gained]! * gained;
        sameBall += odds.illegal[gained]!;
      }
      // After a wide or no-ball everything is as it was before, so the sum has itself in it.
      row.push(runs / (1 - sameBall));
    }
    table.push(row);
  }
  return table;
}

interface Tables {
  /** Chance that the side batting first wins, by balls left, wickets left and runs scored. */
  firstInnings: Float32Array;
  /** Chance that the chasing side wins, by balls left, wickets left and runs still needed. */
  chase: Float32Array;
}
/** Built once, on first use, in a few hundredths of a second. After that an answer is one lookup. */
let tables: Tables | undefined;

/** The place in a table where the entries for these balls and wickets left begin. */
const rowOf = (balls: number, wickets: number) => (balls * (MAX_WICKETS + 1) + wickets) * (MAX_RUNS + 1);

function buildTables(): Tables {
  // At the end, one run short of the target is a tie.
  const chase = workBackwards((needed) => (needed === 0 ? 1 : needed === 1 ? 0.5 : 0), -1);
  const start = rowOf(BALLS, MAX_WICKETS);
  const firstInnings = workBackwards((scored) => 1 - chase[start + Math.min(scored + 1, MAX_RUNS)]!, 1);
  return { firstInnings, chase };
}

/**
 * Fills a table for every number of balls, wickets and runs. `atEnd` is the value when the innings is
 * over. `direction` is 1 when runs count up, and -1 when they count down to a target.
 */
function workBackwards(atEnd: (runs: number) => number, direction: 1 | -1): Float32Array {
  const table = new Float32Array(rowOf(BALLS + 1, 0));
  for (let balls = 0; balls <= BALLS; balls++) {
    const over = Math.floor((BALLS - balls) / BALLS_PER_OVER) + 1;
    for (let wickets = 0; wickets <= MAX_WICKETS; wickets++) {
      const row = rowOf(balls, wickets);
      const isOver = balls === 0 || wickets === 0;
      const odds = oddsOfOneBall(over, wickets <= 3);
      const nextBall = rowOf(balls - 1, wickets);
      const afterWicket = rowOf(balls - 1, wickets - 1);
      // A wide or no-ball adds runs but leaves the same balls, so the furthest rows are filled first.
      for (let step = 0; step <= MAX_RUNS; step++) {
        const runs = direction === 1 ? MAX_RUNS - step : step;
        if (isOver || step === 0) {
          table[row + runs] = atEnd(runs);
          continue;
        }
        let value = odds.wicket * table[afterWicket + runs]!;
        for (let gained = 0; gained < odds.legal.length; gained++) {
          const next = Math.min(MAX_RUNS, Math.max(0, runs + direction * gained));
          value += odds.legal[gained]! * table[nextBall + next]! + odds.illegal[gained]! * table[row + next]!;
        }
        table[row + runs] = value;
      }
    }
  }
  return table;
}

/** The chance of a wicket, and of each number of runs from a legal ball or from a wide or no-ball. */
export function oddsOfOneBall(over: number, isTailender: boolean) {
  const odds = { wicket: 0, legal: Array<number>(8).fill(0), illegal: Array<number>(8).fill(0) };
  const weights = outcomeWeights(over, isTailender);
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [outcome, weight] of weights) {
    const chance = weight / total;
    if (outcome === "wicket") odds.wicket = chance;
    else if (outcome === "wide") {
      odds.illegal[1]! += chance * SINGLE_WIDE_CHANCE;
      odds.illegal[2]! += chance * (1 - SINGLE_WIDE_CHANCE);
    } else if (outcome === "noball") {
      const list = EXTRA_RUNS.noballOffTheBat;
      for (const runs of list) odds.illegal[runs + 1]! += chance / list.length;
    } else {
      const list = outcome === "bye" || outcome === "legbye" ? EXTRA_RUNS[outcome] : [Number(outcome)];
      for (const runs of list) odds.legal[runs]! += chance / list.length;
    }
  }
  return odds;
}
