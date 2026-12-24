import type { GameInnings } from "../db/schema";

/**
 * The Krikbuzz Form Rankings. They are our own numbers, made from the matches of the last two years, and
 * not the rankings of the ICC. The page for fans explains the same formula.
 */

export interface RatedGame {
  id: string;
  date: string;
  teamA: string;
  teamB: string;
  winner: string | null;
  isTie: boolean;
  innings: GameInnings[];
}
export interface RatedLine {
  gameId: string;
  playerId: string;
  team: string;
  batted: number | null;
  runs: number;
  balls: number;
  bowled: number | null;
  bowlBalls: number;
  bowlRuns: number;
  wickets: number;
}

const DAY_MS = 24 * 60 * 60_000;
const START = 1500;
/** The smaller nations mostly play each other. With the same start, the best of them would pass the big ones. */
const SMALL_START = 1200;
const FULL_MEMBERS = new Set([
  ...["Afghanistan", "Australia", "Bangladesh", "England", "India", "Ireland", "New Zealand", "Pakistan"],
  ...["South Africa", "Sri Lanka", "West Indies", "Zimbabwe"],
]);
/** Where a national team starts. The teams of a league all start at 1500. */
export const nationStart = (name: string): number =>
  FULL_MEMBERS.has(name.replace(/ Women$/, "")) ? START : SMALL_START;
const STEP = 32;
/** The performance of half a year ago counts half as much as the one of today. */
const HALF_LIFE_DAYS = 180;
/** Average matches that everybody starts with, so two great days do not make a number one. */
const DOUBT = 6;
export const MIN_INNINGS = 8;
export const MIN_TEAM_GAMES = 5;

export interface TeamRating {
  rating: number;
  matches: number;
  form: string[];
  last: string;
}

/** Elo, as in chess: beating a strong side earns more. `games` must be sorted, the oldest first. */
export function rateTeams(
  games: RatedGame[],
  startOf: (name: string) => number = () => START,
): {
  teams: Map<string, TeamRating>;
  /** How strong each side was before each match. */
  before: Map<string, [number, number]>;
} {
  const teams = new Map<string, TeamRating>();
  const before = new Map<string, [number, number]>();
  const of = (name: string) => {
    const team = teams.get(name) ?? { rating: startOf(name), matches: 0, form: [], last: "" };
    teams.set(name, team);
    return team;
  };
  for (const { id, date, teamA, teamB, winner, isTie } of games) {
    const [a, b] = [of(teamA), of(teamB)];
    before.set(id, [a.rating, b.rating]);
    if (!winner && !isTie) continue;
    const result = isTie ? 0.5 : winner === teamA ? 1 : 0;
    const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
    const change = STEP * (result - expected);
    a.rating += change;
    b.rating -= change;
    for (const [team, won] of [
      [a, result],
      [b, 1 - result],
    ] as const) {
      team.matches += 1;
      team.last = date;
      team.form = [...team.form, won === 1 ? "W" : won === 0 ? "L" : "T"].slice(-5);
    }
  }
  return { teams, before };
}

export interface PlayerRating {
  playerId: string;
  rating: number;
  matches: number;
}

/** A strong opponent makes a performance worth more, and a weak one makes it worth less. */
const strength = (rating: number) => Math.min(1.5, Math.max(0.4, Math.exp((rating - 1650) / 400)));

export function ratePlayers(
  games: Map<string, RatedGame>,
  lines: RatedLine[],
  before: Map<string, [number, number]>,
  today: string,
): Record<"batters" | "bowlers" | "allRounders", PlayerRating[]> {
  let [runs, balls] = [0, 0];
  for (const game of games.values())
    for (const innings of game.innings) {
      runs += innings.runs;
      balls += innings.balls;
    }
  /** Runs per ball that are normal in this kind of cricket. */
  const par = balls > 0 ? runs / balls : 1;

  type Sum = { points: number; weight: number; innings: number };
  const batting = new Map<string, Sum>();
  const bowling = new Map<string, Sum>();
  const add = (sums: Map<string, Sum>, playerId: string, points: number, weight: number) => {
    const sum = sums.get(playerId) ?? { points: 0, weight: 0, innings: 0 };
    sums.set(playerId, {
      points: sum.points + Math.max(0, points) * weight,
      weight: sum.weight + weight,
      innings: sum.innings + 1,
    });
  };
  for (const line of lines) {
    const game = games.get(line.gameId);
    const ratings = before.get(line.gameId);
    if (!game || !ratings) continue;
    const age = (Date.parse(today) - Date.parse(game.date)) / DAY_MS;
    const weight = 0.5 ** (age / HALF_LIFE_DAYS);
    const against = strength(line.team === game.teamA ? ratings[1] : ratings[0]);
    if (line.batted !== null)
      add(batting, line.playerId, (line.runs + 0.5 * (line.runs - line.balls * par)) * against, weight);
    if (line.bowled !== null)
      add(
        bowling,
        line.playerId,
        (20 * line.wickets + 0.8 * (line.bowlBalls * par - line.bowlRuns)) * against,
        weight,
      );
  }
  const rank = (sums: Map<string, Sum>): PlayerRating[] =>
    [...sums]
      .filter(([, { innings }]) => innings >= MIN_INNINGS)
      .map(([playerId, { points, weight, innings }]) => ({
        playerId,
        rating: Math.round((20 * points) / (weight + DOUBT)),
        matches: innings,
      }))
      .sort((a, b) => b.rating - a.rating);
  const batters = rank(batting);
  const bowlers = rank(bowling);
  const bowls = new Map(bowlers.map((each) => [each.playerId, each]));
  const allRounders = batters
    .flatMap((bat) => {
      const bowl = bowls.get(bat.playerId);
      if (!bowl) return [];
      return [{ ...bat, rating: Math.round(Math.sqrt(bat.rating * bowl.rating)) }];
    })
    .sort((a, b) => b.rating - a.rating);
  return { batters, bowlers, allRounders };
}
