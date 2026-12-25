import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import {
  DEMO_MATCH,
  matchOfTeam,
  otherTeam,
  type PlayerSeason,
  type Season,
  type TeamSeason,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { balls } from "../db/schema";
import { getMatch } from "./matches";

/** Enough to be meaningful, and few enough that the database counts them in a moment. */
export const SEASON_MATCHES = 50;
const EMPTY: Season = { matches: 0, players: [], table: [] };
const number = (value: ReturnType<typeof sql>) => sql<number>`(${value})::int`;

/**
 * Statistics over the last finished matches. They change only when a match ends, so each match counts them
 * once, and every fan after that gets the same answer from memory.
 */
export class SeasonStats {
  private readonly known = new Map<string, { round: number; season: Promise<Season> }>();

  constructor(private readonly db: Db) {}

  async get(matchId: string): Promise<Season> {
    const { round, state } = await getMatch(this.db, matchId);
    // A real match is one match, however often it is played again.
    if (matchOfTeam(state.innings[0]!.battingTeamId).record) return EMPTY;
    const known = this.known.get(matchId);
    if (known?.round === round) return known.season;
    const season = countSeason(this.db, matchId, round);
    this.known.set(matchId, { round, season });
    // After an error the next fan tries again.
    season.catch(() => this.known.delete(matchId));
    return season;
  }
}

async function countSeason(db: Db, matchId: string, round: number): Promise<Season> {
  const inSeason = and(
    eq(balls.matchId, matchId),
    gte(balls.round, round - SEASON_MATCHES),
    lt(balls.round, round),
    // The invented teams of before are still stored, and are not in this season.
    inArray(
      balls.battingTeamId,
      DEMO_MATCH.teams.map((team) => team.id),
    ),
  );
  const isWide = sql`${balls.extraType} IS NOT DISTINCT FROM 'wide'`;
  const isLegal = sql`(${balls.extraType} IS NULL OR ${balls.extraType} NOT IN ('wide', 'noball'))`;

  const batting = await db
    .select({
      playerId: balls.strikerId,
      teamId: balls.battingTeamId,
      round: balls.round,
      runs: number(sql`SUM(${balls.batRuns})`),
      balls: number(sql`COUNT(*) FILTER (WHERE NOT ${isWide})`),
      fours: number(sql`COUNT(*) FILTER (WHERE ${balls.boundary} = 4 AND ${balls.batRuns} = 4)`),
      sixes: number(sql`COUNT(*) FILTER (WHERE ${balls.boundary} = 6 AND ${balls.batRuns} = 6)`),
    })
    .from(balls)
    .where(inSeason)
    .groupBy(balls.strikerId, balls.battingTeamId, balls.round);
  const outs = await db
    .select({ playerId: balls.playerOutId, outs: number(sql`COUNT(*)`) })
    .from(balls)
    .where(and(inSeason, sql`${balls.playerOutId} IS NOT NULL`))
    .groupBy(balls.playerOutId);
  const bowling = await db
    .select({
      playerId: balls.bowlerId,
      teamId: balls.battingTeamId,
      round: balls.round,
      legalBalls: number(sql`COUNT(*) FILTER (WHERE ${isLegal})`),
      // Byes and leg-byes are not the fault of the bowler.
      runs: number(sql`SUM(${balls.batRuns} + CASE WHEN ${isLegal} THEN 0 ELSE ${balls.extraRuns} END)`),
      wickets: number(sql`COUNT(*) FILTER (WHERE ${balls.wicketKind} <> 'runout')`),
    })
    .from(balls)
    .where(inSeason)
    .groupBy(balls.bowlerId, balls.battingTeamId, balls.round);
  const scores = await db
    .select({
      round: balls.round,
      innings: balls.innings,
      teamId: balls.battingTeamId,
      runs: number(sql`MAX(${balls.scoreRuns})`),
      wickets: number(sql`MAX(${balls.scoreWickets})`),
      legalBalls: number(sql`MAX(${balls.scoreLegalBalls})`),
    })
    .from(balls)
    .where(inSeason)
    .groupBy(balls.round, balls.innings, balls.battingTeamId)
    .orderBy(balls.round, balls.innings);

  const players = new Map<string, PlayerSeason>();
  const playerOf = (playerId: string, teamId: string) => {
    const player = players.get(playerId) ?? {
      playerId,
      teamId,
      batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, outs: 0, highest: 0 },
      bowling: { innings: 0, legalBalls: 0, runs: 0, wickets: 0, mostWickets: 0 },
    };
    players.set(playerId, player);
    return player;
  };
  for (const row of batting) {
    const { batting: total } = playerOf(row.playerId, row.teamId);
    total.innings += 1;
    for (const key of ["runs", "balls", "fours", "sixes"] as const) total[key] += row[key];
    total.highest = Math.max(total.highest, row.runs);
  }
  for (const { playerId, outs: count } of outs) {
    const player = players.get(playerId!);
    if (player) player.batting.outs = count;
  }
  for (const row of bowling) {
    const { bowling: total } = playerOf(row.playerId, otherTeam(row.teamId).id);
    total.innings += 1;
    for (const key of ["legalBalls", "runs", "wickets"] as const) total[key] += row[key];
    total.mostWickets = Math.max(total.mostWickets, row.wickets);
  }
  const rounds = [...new Set(scores.map((each) => each.round))]
    .map((each) => scores.filter((score) => score.round === each))
    // The oldest match can have lost its first balls already.
    .filter((innings) => innings.length === 2);
  return { matches: rounds.length, players: [...players.values()], table: countTable(rounds) };
}

interface InningsScore {
  teamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
}

/** Two points for a win and one for a tie, as in every T20 league. */
export function countTable(rounds: InningsScore[][]): TeamSeason[] {
  const teams = new Map<string, TeamSeason & { for: [number, number]; against: [number, number] }>();
  for (const innings of rounds) {
    for (const [index, own] of innings.entries()) {
      const other = innings[1 - index]!;
      const team = teams.get(own.teamId) ?? {
        ...{ teamId: own.teamId, played: 0, won: 0, lost: 0, tied: 0, points: 0, netRunRate: 0 },
        ...{ form: [], for: [0, 0], against: [0, 0] },
      };
      teams.set(own.teamId, team);
      const result = own.runs > other.runs ? "W" : own.runs < other.runs ? "L" : "T";
      team.played += 1;
      team[({ W: "won", L: "lost", T: "tied" } as const)[result]] += 1;
      team.points += { W: 2, L: 0, T: 1 }[result];
      team.form = [...team.form, result].slice(-5);
      // A side that is all out counts as having used all its overs. That is the rule of net run rate.
      const ballsOf = (each: InningsScore) => (each.wickets === 10 ? 120 : each.legalBalls);
      team.for = [team.for[0] + own.runs, team.for[1] + ballsOf(own)];
      team.against = [team.against[0] + other.runs, team.against[1] + ballsOf(other)];
    }
  }
  return [...teams.values()]
    .map(({ for: scored, against, ...team }) => ({
      ...team,
      netRunRate: Number(((scored[0] / scored[1] - against[0] / against[1]) * 6).toFixed(2)),
    }))
    .sort((a, b) => b.points - a.points || b.netRunRate - a.netRunRate);
}
