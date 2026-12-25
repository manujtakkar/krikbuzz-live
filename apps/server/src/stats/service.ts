import { and, count, desc, eq, gte, inArray, lte, max, min, or, sql } from "drizzle-orm";
import {
  oversOf,
  type Competition,
  type CompetitionPage,
  type GamePage,
  type GameSummary,
  type InningsCard,
  type Leader,
  type PlayerPage,
  type PlayerRecord,
  type Rankings,
  type SearchResults,
  type StatsOverview,
  type TeamPage,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { gameLines, games, people, statFiles } from "../db/schema";
import { MIN_TEAM_GAMES, nationStart, ratePlayers, rateTeams, type PlayerRating } from "./ratings";
import { COMPETITIONS } from "./sheet";

const TOP = 20;
const LEADERS = 10;
const RECENT = 12;
const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60_000;
type Game = typeof games.$inferSelect;

export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const nameOf = (competitionId: string) =>
  COMPETITIONS.find(({ id }) => id === competitionId)?.name ?? competitionId;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const whole = (value: ReturnType<typeof sql>) => sql<number>`(${value})::int`;

/**
 * Statistics of real matches, all counted from the tables that the importer fills. What many fans ask for is
 * kept in memory until the importer brings new matches.
 */
export class StatsService {
  private kept = new Map<string, Promise<unknown>>();

  constructor(private readonly db: Db) {}

  /** Called after new matches were stored. */
  forget(): void {
    this.kept = new Map();
  }

  private keep<T>(key: string, make: () => Promise<T>): Promise<T> {
    const known = this.kept.get(key) as Promise<T> | undefined;
    if (known) return known;
    if (this.kept.size >= 200) this.kept.delete(this.kept.keys().next().value!);
    const made = make();
    this.kept.set(key, made);
    // What is missing now can be there after the next import, and an error must not stay.
    made.then(
      (value) => value === null && this.kept.delete(key),
      () => this.kept.delete(key),
    );
    return made;
  }

  async overview(): Promise<StatsOverview> {
    const known = await this.keep("overview", () => this.countCompetitions());
    return known ?? { isReady: false, updatedAt: null, competitions: [] };
  }

  private async countCompetitions(): Promise<StatsOverview | null> {
    const rows = await this.db
      .select({
        id: games.competition,
        matches: count(),
        from: min(games.date),
        to: max(games.date),
      })
      .from(games)
      .groupBy(games.competition);
    const [read] = await this.db.select({ at: max(statFiles.readAt) }).from(statFiles);
    const competitions = COMPETITIONS.flatMap(({ id, name }): Competition[] => {
      const row = rows.find((each) => each.id === id);
      return row ? [{ id, name, matches: row.matches, from: row.from!, to: row.to! }] : [];
    });
    if (competitions.length === 0) return null;
    return { isReady: true, updatedAt: read?.at ? Number(read.at) : null, competitions };
  }

  private async competition(id: string): Promise<Competition | null> {
    return (await this.overview()).competitions.find((each) => each.id === id) ?? null;
  }

  rankings(competitionId: string): Promise<Rankings | null> {
    return this.keep(`rankings:${competitionId}`, async () => {
      const competition = await this.competition(competitionId);
      if (!competition) return null;
      const all = await this.db
        .select()
        .from(games)
        .where(eq(games.competition, competitionId))
        .orderBy(games.date, games.id);
      const { teams, before } = rateTeams(all, /^(t20i|odi)-/.test(competitionId) ? nationStart : undefined);
      // The two years end with the newest match we have, so an old file still gives a full table.
      const since = dayOf(Date.parse(competition.to) - TWO_YEARS_MS);
      const recent = new Map(all.filter(({ date }) => date >= since).map((game) => [game.id, game]));
      const lines = await this.db
        .select({
          ...{ gameId: gameLines.gameId, playerId: gameLines.playerId, team: gameLines.team },
          ...{ batted: gameLines.batted, runs: gameLines.runs, balls: gameLines.balls },
          ...{ bowled: gameLines.bowled, bowlBalls: gameLines.bowlBalls },
          ...{ bowlRuns: gameLines.bowlRuns, wickets: gameLines.wickets },
        })
        .from(gameLines)
        .innerJoin(games, eq(games.id, gameLines.gameId))
        .where(and(eq(games.competition, competitionId), gte(games.date, since)));
      const rated = ratePlayers(recent, lines, before, competition.to);
      const known = await this.persons(
        Object.values(rated).flatMap((list) => list.slice(0, TOP).map(({ playerId }) => playerId)),
      );
      // The side in this competition, which can be another one than that of the player's newest match.
      const sideOf = new Map(lines.map(({ playerId, team }) => [playerId, team]));
      const named = (list: PlayerRating[]) =>
        list.slice(0, TOP).map((each) => ({
          ...each,
          name: known.get(each.playerId)?.name ?? "Unknown player",
          team: sideOf.get(each.playerId) ?? "",
        }));
      return {
        competition,
        teams: [...teams]
          .filter(([, { last, matches }]) => last >= since && matches >= MIN_TEAM_GAMES)
          .sort(([, a], [, b]) => b.rating - a.rating)
          .slice(0, TOP)
          .map(([name, { rating, matches, form }]) => ({
            ...{ teamId: slugOf(name), name, rating: Math.round(rating), matches, form },
          })),
        batters: named(rated.batters),
        bowlers: named(rated.bowlers),
        allRounders: named(rated.allRounders),
      };
    });
  }

  competitionPage(competitionId: string, season: string | null): Promise<CompetitionPage | null> {
    return this.keep(`competition:${competitionId}:${season}`, async () => {
      const competition = await this.competition(competitionId);
      if (!competition) return null;
      const seasons = await this.db
        .select({ season: games.season, last: max(games.date) })
        .from(games)
        .where(eq(games.competition, competitionId))
        .groupBy(games.season)
        .orderBy(desc(max(games.date)));
      if (season && !seasons.some((each) => each.season === season)) return null;
      const where = and(eq(games.competition, competitionId), season ? eq(games.season, season) : undefined);
      const [runs, wickets, sixes, results] = await Promise.all([
        this.leaders(where, "runs"),
        this.leaders(where, "wickets"),
        this.leaders(where, "sixes"),
        this.db.select().from(games).where(where).orderBy(desc(games.date), desc(games.id)).limit(RECENT),
      ]);
      return {
        ...{ competition, seasons: seasons.map((each) => each.season), season, runs, wickets, sixes },
        results: results.map(toSummary),
      };
    });
  }

  private async leaders(where: ReturnType<typeof and>, what: Count): Promise<Leader[]> {
    const value = whole(COUNTS[what]);
    const rows = await this.db
      .select({ playerId: gameLines.playerId, value, team: sql<string>`MAX(${gameLines.team})` })
      .from(gameLines)
      .innerJoin(games, eq(games.id, gameLines.gameId))
      .where(where)
      .groupBy(gameLines.playerId)
      .orderBy(desc(value), gameLines.playerId)
      .limit(LEADERS);
    const known = await this.persons(rows.map(({ playerId }) => playerId));
    return rows.map((row) => ({ ...row, name: known.get(row.playerId)?.name ?? "Unknown player" }));
  }

  /** The players with the most of something in a competition, in all of it or in one calendar year. */
  best(competitionId: string, year: string | null, what: Count): Promise<Leader[]> {
    return this.keep(`best:${competitionId}:${year}:${what}`, () =>
      this.leaders(and(eq(games.competition, competitionId), year ? within(year) : undefined), what),
    );
  }

  /** Every match of two sides, newest first. */
  meetings(a: string, b: string, competitionId: string | null): Promise<GameSummary[]> {
    return this.keep(`meetings:${[a, b].sort().join()}:${competitionId}`, async () => {
      const rows = await this.db
        .select()
        .from(games)
        .where(
          and(
            or(and(eq(games.teamA, a), eq(games.teamB, b)), and(eq(games.teamA, b), eq(games.teamB, a))),
            competitionId ? eq(games.competition, competitionId) : undefined,
          ),
        )
        .orderBy(desc(games.date), desc(games.id));
      return rows.map(toSummary);
    });
  }

  /** The last match of a year, which is the final in a league. */
  async final(competitionId: string, year: string): Promise<GameSummary | null> {
    const [game] = await this.db
      .select()
      .from(games)
      .where(and(eq(games.competition, competitionId), within(year)))
      .orderBy(desc(games.date), desc(games.id))
      .limit(1);
    return game ? toSummary(game) : null;
  }

  private async persons(ids: string[]): Promise<Map<string, typeof people.$inferSelect>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.select().from(people).where(inArray(people.id, ids));
    return new Map(rows.map((row) => [row.id, row]));
  }

  async game(id: string): Promise<GamePage | null> {
    const [game] = await this.db.select().from(games).where(eq(games.id, id));
    if (!game) return null;
    const lines = await this.db.select().from(gameLines).where(eq(gameLines.gameId, id));
    const known = await this.persons(lines.map(({ playerId }) => playerId));
    const name = (playerId: string) => known.get(playerId)?.name ?? "Unknown player";
    const innings = game.innings.map((total, index): InningsCard => {
      const own = lines.filter((line) => line.innings === index + 1);
      return {
        title: total.team,
        score: scoreOf(total),
        extras: total.extras,
        batting: own
          .filter(({ batted }) => batted !== null)
          .sort((a, b) => a.batted! - b.batted!)
          .map((line) => ({
            ...{ playerId: line.playerId, name: name(line.playerId), how: line.how ?? "not out" },
            ...{ runs: line.runs, balls: line.balls, fours: line.fours, sixes: line.sixes },
          })),
        bowling: own
          .filter(({ bowled }) => bowled !== null)
          .sort((a, b) => a.bowled! - b.bowled!)
          .map((line) => ({
            ...{ playerId: line.playerId, name: name(line.playerId), overs: oversOf(line.bowlBalls) },
            ...{ maidens: line.maidens, runs: line.bowlRuns, wickets: line.wickets },
          })),
      };
    });
    return { game: toSummary(game), innings };
  }

  player(id: string): Promise<PlayerPage | null> {
    return this.keep(`player:${id}`, async () => {
      const person = (await this.persons([id])).get(id);
      if (!person) return null;
      const rows = await this.db
        .select({ line: gameLines, game: games })
        .from(gameLines)
        .innerJoin(games, eq(games.id, gameLines.gameId))
        .where(eq(gameLines.playerId, id))
        .orderBy(desc(games.date), desc(games.id));
      const byCompetition = Map.groupBy(rows, ({ game }) => game.competition);
      const byGame = [...Map.groupBy(rows, ({ game }) => game.id).values()].slice(0, RECENT);
      return {
        ...{ id, name: person.name, team: person.team, teamId: slugOf(person.team) },
        records: COMPETITIONS.flatMap((each) => {
          const own = byCompetition.get(each.id);
          return own
            ? [
                recordOf(
                  each.name,
                  own.map(({ line }) => line),
                ),
              ]
            : [];
        }),
        recent: byGame.map((own) => {
          const { game, line } = own[0]!;
          const bat = own.find((each) => each.line.batted !== null)?.line;
          const bowl = own.find((each) => each.line.bowled !== null)?.line;
          return {
            ...{ gameId: game.id, date: game.date, competition: nameOf(game.competition) },
            against: line.team === game.teamA ? game.teamB : game.teamA,
            batting: bat ? { runs: bat.runs, balls: bat.balls, isOut: bat.isOut } : null,
            bowling: bowl
              ? { overs: oversOf(bowl.bowlBalls), runs: bowl.bowlRuns, wickets: bowl.wickets }
              : null,
          };
        }),
      };
    });
  }

  /** Every team by its address. */
  teams(): Promise<Map<string, string>> {
    return this.keep("teams", async () => {
      const [a, b] = await Promise.all([
        this.db.selectDistinct({ name: games.teamA }).from(games),
        this.db.selectDistinct({ name: games.teamB }).from(games),
      ]);
      return new Map([...a, ...b].map(({ name }) => [slugOf(name), name]));
    });
  }

  async team(id: string): Promise<TeamPage | null> {
    const name = (await this.teams()).get(id);
    if (!name) return null;
    return this.keep(`team:${id}`, async () => {
      const all = await this.db
        .select()
        .from(games)
        .where(or(eq(games.teamA, name), eq(games.teamB, name)))
        .orderBy(desc(games.date), desc(games.id));
      const tally = (own: Game[]) => ({
        played: own.length,
        won: own.filter(({ winner }) => winner === name).length,
        lost: own.filter(({ winner }) => winner !== null && winner !== name).length,
      });
      // The squad of today, not of twenty years ago.
      const since = dayOf(Date.parse(all[0]!.date) - TWO_YEARS_MS);
      const recent = and(eq(gameLines.team, name), gte(games.date, since));
      const [batters, bowlers] = await Promise.all([
        this.leaders(recent, "runs"),
        this.leaders(recent, "wickets"),
      ]);
      return {
        ...{ id, name, results: all.slice(0, RECENT).map(toSummary), batters, bowlers },
        competitions: COMPETITIONS.flatMap((each) => {
          const own = all.filter(({ competition }) => competition === each.id);
          const { played, won, lost } = tally(own);
          return played > 0 ? [{ name: each.name, played, won, lost, other: played - won - lost }] : [];
        }),
        opponents: [...Map.groupBy(all, (game) => (game.teamA === name ? game.teamB : game.teamA))]
          .map(([other, own]) => ({ teamId: slugOf(other), name: other, ...tally(own) }))
          .sort((a, b) => b.played - a.played)
          .slice(0, 12),
      };
    });
  }

  /** Cricsheet writes "RG Sharma", and a fan writes "rohit sharma". The surname and the first letter must fit. */
  async search(query: string): Promise<SearchResults> {
    // Players of today come before those of twenty years ago.
    return this.find(query, sql`${people.lastPlayed} DESC`);
  }

  /** The player a fan means by "Kohli": the one with that name who played most. */
  async findPlayer(name: string): Promise<SearchResults["players"][number] | null> {
    const often = sql`(SELECT COUNT(*) FROM ${gameLines} WHERE ${gameLines.playerId} = ${people.id}) DESC`;
    return (await this.find(name, often)).players[0] ?? null;
  }

  private async find(query: string, order: ReturnType<typeof sql>): Promise<SearchResults> {
    const words = query
      .toLowerCase()
      .split(/[^\p{L}\p{N}'-]+/u)
      .filter(Boolean);
    if (words.length === 0) return { players: [], teams: [] };
    const plain = (value: string) => value.replace(/[\\%_]/g, "\\$&");
    const surname = plain(words.at(-1)!);
    const first = words.length > 1 ? words[0]![0]! : null;
    const rows = await this.db
      .select({ id: people.id, name: people.name, team: people.team })
      .from(people)
      .where(
        or(
          sql`${people.name} ILIKE ${`%${plain(words.join(" "))}%`}`,
          first
            ? sql`${people.name} ILIKE ${`${plain(first)}%`} AND ${people.name} ILIKE ${`% ${surname}%`}`
            : undefined,
        ),
      )
      .orderBy(order, people.name)
      .limit(TOP);
    const teams = [...(await this.teams())]
      .filter(([, name]) => words.every((word) => name.toLowerCase().includes(word)))
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.length - b.name.length)
      .slice(0, 8);
    return { players: rows, teams };
  }
}

/** What `best` can count. Each is one number for one player. */
export const COUNTS = {
  runs: sql`SUM(${gameLines.runs})`,
  wickets: sql`SUM(${gameLines.wickets})`,
  sixes: sql`SUM(${gameLines.sixes})`,
  fours: sql`SUM(${gameLines.fours})`,
  hundreds: sql`COUNT(*) FILTER (WHERE ${gameLines.runs} >= 100)`,
  fifties: sql`COUNT(*) FILTER (WHERE ${gameLines.runs} BETWEEN 50 AND 99)`,
  highest: sql`MAX(${gameLines.runs})`,
  matches: sql`COUNT(DISTINCT ${gameLines.gameId})`,
};
export type Count = keyof typeof COUNTS;

/** By date, because the IPL of 2008 is the season "2007/08" at Cricsheet, and that of 2020 is "2020/21". */
const within = (year: string) => and(gte(games.date, `${year}-01-01`), lte(games.date, `${year}-12-31`));

const scoreOf = (innings: Game["innings"][number]) =>
  `${innings.runs}/${innings.wickets} (${oversOf(innings.balls)})`;

/** The side that batted first is at the top. */
function toSummary(game: Game): GameSummary {
  const names = [game.teamA, game.teamB];
  if (game.innings[0]?.team === game.teamB) names.reverse();
  return {
    ...{ id: game.id, competitionId: game.competition, date: game.date, event: game.event },
    ...{ venue: game.venue, result: game.result },
    teams: names.map((name) => ({
      teamId: slugOf(name),
      name,
      score:
        game.innings
          .filter(({ team }) => team === name)
          .map(scoreOf)
          .join(" & ") || null,
      isWinner: game.winner === name,
    })),
  };
}

function recordOf(competition: string, lines: (typeof gameLines.$inferSelect)[]): PlayerRecord {
  const bats = lines.filter(({ batted }) => batted !== null);
  const spells = lines.filter(({ bowled }) => bowled !== null);
  const sum = <T>(list: T[], value: (each: T) => number) => list.reduce((all, each) => all + value(each), 0);
  const top = [...bats].sort((a, b) => b.runs - a.runs || Number(a.isOut) - Number(b.isOut))[0];
  const best = [...spells].sort((a, b) => b.wickets - a.wickets || a.bowlRuns - b.bowlRuns)[0];
  return {
    competition,
    matches: new Set(lines.map(({ gameId }) => gameId)).size,
    batting: {
      innings: bats.length,
      runs: sum(bats, ({ runs }) => runs),
      balls: sum(bats, ({ balls }) => balls),
      outs: bats.filter(({ isOut }) => isOut).length,
      highest: top?.runs ?? 0,
      isHighestNotOut: top ? !top.isOut : false,
      fifties: bats.filter(({ runs }) => runs >= 50 && runs < 100).length,
      hundreds: bats.filter(({ runs }) => runs >= 100).length,
      fours: sum(bats, ({ fours }) => fours),
      sixes: sum(bats, ({ sixes }) => sixes),
    },
    bowling: {
      innings: spells.length,
      balls: sum(spells, ({ bowlBalls }) => bowlBalls),
      runs: sum(spells, ({ bowlRuns }) => bowlRuns),
      wickets: sum(spells, ({ wickets }) => wickets),
      best: best ? `${best.wickets}/${best.bowlRuns}` : null,
      fourWickets: spells.filter(({ wickets }) => wickets >= 4).length,
    },
  };
}
