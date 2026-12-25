import type { InningsCard, SeriesPage, WorldMatch, WorldMatchPage, WorldScores } from "@krikbuzz/shared";
import { z } from "zod";
import type { CricketApi } from "./cricketApi";

const HOUR_MS = 60 * 60_000;
const FIXTURES_MS = 4 * HOUR_MS;
const SERIES_MS = 6 * HOUR_MS;
const TABLE_MS = 3 * HOUR_MS;

const text = z
  .string()
  .nullish()
  .transform((value) => value ?? "");
const count = z.coerce.number().catch(0);
const currentMatch = z.object({
  id: z.string(),
  name: z.string(),
  matchType: text,
  status: text,
  venue: text,
  dateTimeGMT: text,
  teams: z
    .array(z.string())
    .nullish()
    .transform((value) => value ?? []),
  teamInfo: z
    .array(z.object({ name: z.string(), shortname: z.string().optional() }))
    .nullish()
    .transform((value) => value ?? []),
  score: z
    .array(z.object({ r: count, w: count, o: count, inning: text }))
    .nullish()
    .transform((value) => value ?? []),
  series_id: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  matchStarted: z.boolean().catch(false),
  matchEnded: z.boolean().catch(false),
});
type CurrentMatch = z.output<typeof currentMatch>;

/** A line of the short list, which also has the fixtures of the next days. */
const listedMatch = z.object({
  id: z.string(),
  dateTimeGMT: text,
  matchType: text,
  status: text,
  ms: text,
  t1: z.string().min(1),
  t2: z.string().min(1),
  t1s: text,
  t2s: text,
  series: text,
});

const person = z
  .object({ name: text })
  .nullish()
  .transform((value) => value?.name ?? "");
const scorecard = currentMatch.extend({
  tossWinner: text,
  tossChoice: text,
  scorecard: z
    .array(
      z.object({
        inning: text,
        extras: z.object({ r: count }).nullish(),
        batting: z
          .array(
            z.object({
              batsman: person,
              "dismissal-text": text,
              r: count,
              b: count,
              "4s": count,
              "6s": count,
            }),
          )
          .catch([]),
        bowling: z.array(z.object({ bowler: person, o: count, m: count, r: count, w: count })).catch([]),
      }),
    )
    .nullish()
    .transform((value) => value ?? []),
});
const seriesInfo = z.object({
  info: z.object({ name: text }).nullish(),
  matchList: z.array(z.unknown()).catch([]),
});
const tableRow = z.object({
  teamname: z.string(),
  matches: count,
  wins: count,
  loss: count,
  ties: count,
  nr: count,
});

/** One entry with a new shape must not hide all the others. */
function readAll<T extends z.ZodType>(schema: T, data: unknown): z.output<T>[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((each) => {
    const read = schema.safeParse(each);
    return read.success ? [read.data] : [];
  });
}

/**
 * Real matches from CricketData. They are asked for only when a fan looks, and everybody gets the same
 * answer, so the number of fans does not change the number of requests. Our own matches never wait for this.
 */
export class WorldService {
  private readonly seen = new Map<string, WorldMatch>();

  constructor(private readonly api: CricketApi) {}

  async get(now = Date.now()): Promise<WorldScores> {
    if (!this.api.isConnected) return { isConnected: false, updatedAt: null, matches: [] };
    const freshMs = await this.api.listGapMs(now);
    const [current, list] = await Promise.all([
      this.api.ask("currentMatches", { offset: "0" }, { freshMs, isList: true }, now),
      this.api.ask("cricScore", {}, { freshMs: FIXTURES_MS, isList: true }, now),
    ]);
    const matches = new Map<string, WorldMatch>();
    for (const each of readAll(listedMatch, list?.data)) matches.set(each.id, fromList(each));
    // The detailed list is newer, and knows the venue and the series.
    for (const each of readAll(currentMatch, current?.data)) matches.set(each.id, toWorldMatch(each));
    const oldest = now - 4 * 24 * HOUR_MS;
    const wanted = [...matches.values()].filter(({ startsAt, stage }) =>
      // A fixture of yesterday that still has not started is an old entry.
      stage === "upcoming" ? startsAt !== null && startsAt > now - 6 * HOUR_MS : (startsAt ?? now) > oldest,
    );
    for (const match of wanted) this.see(match);
    return { isConnected: true, updatedAt: current?.fetchedAt ?? null, matches: wanted.sort(byStage) };
  }

  /** Null for a match that no list has shown, so nobody can spend our requests on invented addresses. */
  async match(id: string, now = Date.now()): Promise<Omit<WorldMatchPage, "video"> | null> {
    const question = `match_scorecard?${new URLSearchParams({ id })}`;
    let stored = await this.api.stored(question);
    if (!this.seen.has(id)) await this.get(now);
    const listed = this.seen.get(id);
    if (!listed && !stored) return null;
    if (listed?.stage === "upcoming")
      return { match: listed, toss: null, innings: [], missing: "not-started", updatedAt: null };

    const wasFinal = scorecard.safeParse(stored?.data).data?.matchEnded ?? false;
    if (!wasFinal) {
      const freshMs = await this.api.listGapMs(now);
      stored = await this.api.ask("match_scorecard", { id }, { freshMs }, now);
    }
    const card = scorecard.safeParse(stored?.data).data;
    if (!card) {
      const missing = stored ? "not-offered" : "try-later";
      return listed ? { match: listed, toss: null, innings: [], missing, updatedAt: null } : null;
    }
    const detailed = toWorldMatch(card);
    // The list can be newer than the scorecard, and then its score and status are right.
    const match = listed && !card.matchEnded ? listed : detailed;
    const innings = card.scorecard.map((each, index) => toCard(each, card, index));
    return {
      match,
      toss:
        card.tossWinner &&
        `${capital(card.tossWinner)} won the toss and chose to ${card.tossChoice || "play"}`,
      innings: innings.filter(({ batting }) => batting.length > 0),
      missing: innings.some(({ batting }) => batting.length > 0) ? null : "not-offered",
      updatedAt: stored!.fetchedAt,
    };
  }

  async series(id: string, now = Date.now()): Promise<SeriesPage | null> {
    const isStored = await this.api.stored(`series_info?${new URLSearchParams({ id })}`);
    if (!isStored) {
      await this.get(now);
      if (![...this.seen.values()].some(({ seriesId }) => seriesId === id)) return null;
    }
    const answer = await this.api.ask("series_info", { id }, { freshMs: SERIES_MS }, now);
    const info = seriesInfo.safeParse(answer?.data).data;
    if (!answer || !info) return null;
    const points = await this.api.ask("series_points", { id }, { freshMs: TABLE_MS }, now);
    const name = info.info?.name || "Series";
    const matches = readAll(currentMatch, info.matchList).map((each) => {
      const own = toWorldMatch({ ...each, series_id: id });
      const newer = this.seen.get(own.id);
      const match = { ...(newer && newer.stage !== "upcoming" ? newer : own), league: name };
      this.see(match);
      return match;
    });
    return {
      id,
      name,
      matches: matches.sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0)),
      table: readAll(tableRow, points?.data)
        .map((row) => ({
          ...{ team: row.teamname, played: row.matches, won: row.wins, lost: row.loss },
          ...{ tied: row.ties, noResult: row.nr },
        }))
        .sort((a, b) => 2 * (b.won - a.won) + (b.tied + b.noResult - a.tied - a.noResult)),
      updatedAt: answer.fetchedAt,
    };
  }

  private see(match: WorldMatch): void {
    if (this.seen.size >= 2_000) this.seen.delete(this.seen.keys().next().value!);
    this.seen.set(match.id, match);
  }
}

const ORDER = { live: 0, finished: 1, upcoming: 2 };
const hasScore = (match: WorldMatch) => match.teams.some(({ score }) => score !== null);
/** What is on now comes first, then the newest results, then the next fixtures. */
const byStage = (a: WorldMatch, b: WorldMatch) =>
  ORDER[a.stage] - ORDER[b.stage] ||
  Number(b.isInternational) - Number(a.isInternational) ||
  Number(hasScore(b)) - Number(hasScore(a)) ||
  ((a.startsAt ?? 0) - (b.startsAt ?? 0)) * (a.stage === "upcoming" ? 1 : -1);

const NATIONS = new Set(
  (
    "Afghanistan,Australia,Bangladesh,England,India,Ireland,New Zealand,Pakistan,South Africa,Sri Lanka," +
    "West Indies,Zimbabwe,Scotland,Netherlands,Namibia,Nepal,Oman,United Arab Emirates,Canada," +
    "United States of America,Papua New Guinea,Uganda,Kenya,Hong Kong,Hong Kong China,Thailand,Philippines," +
    "Singapore,Malaysia,Indonesia,Japan,Germany,Italy,Jersey,Guernsey,Denmark,Austria,Belgium,Spain,Norway," +
    "Sweden,Finland,France,Portugal,Switzerland,Bermuda,Cayman Islands,Argentina,Brazil,Kuwait,Qatar,Bahrain," +
    "Saudi Arabia,Tanzania,Nigeria,Rwanda,Botswana,Malawi,Mozambique,Ghana,Bhutan,Maldives,Cambodia,China," +
    "South Korea,Mongolia,Myanmar,Vanuatu,Samoa,Fiji,Cook Islands"
  ).split(","),
);
const isNation = (name: string) =>
  NATIONS.has(name.replace(/ (Women|U19|A|Women U19|U19 Women)$/i, "").trim());

function commonOf(teams: string[], date: string, title: string) {
  const startsAt = date ? Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(date) ? date : `${date}Z`) : NaN;
  return {
    startsAt: Number.isNaN(startsAt) ? null : startsAt,
    isInternational: teams.length === 2 && teams.every(isNation),
    isWomen: /\bwomen\b/i.test(`${title} ${teams.join(" ")}`),
  };
}

function fromList(match: z.output<typeof listedMatch>): WorldMatch {
  const teams = (
    [
      ["t1", "t1s"],
      ["t2", "t2s"],
    ] as const
  ).map(([name, score]) => {
    const [, full = match[name], code] = /^(.*?)\s*\[([^\]]*)\]$/.exec(match[name]) ?? [];
    return { name: full, code: code || codeOf(full), score: match[score] || null };
  });
  // This list does not say who batted first, but a result does: runs defend a score, and wickets chase one.
  const [, winner = "", unit] = /^(.*) won by \d+ (run|wic|wkt)/i.exec(match.status) ?? [];
  const isWinnerFirst = teams[0]!.name.toLowerCase() === winner.toLowerCase();
  if (winner && isWinnerFirst !== (unit!.toLowerCase() === "run")) teams.reverse();
  const names = teams.map(({ name }) => name);
  return {
    ...{ id: match.id, league: match.series || "Other matches", title: names.join(" vs ") },
    ...{ status: match.status, venue: "", seriesId: null, teams },
    stage: match.ms === "live" ? "live" : match.ms === "result" ? "finished" : "upcoming",
    ...commonOf(names, match.dateTimeGMT, match.series),
    format: formatOf(match.matchType, teams),
  };
}

/** The provider calls some matches over 50 overs T20. The overs that were bowled know better. */
function formatOf(matchType: string, teams: WorldMatch["teams"]): string {
  const kind = matchType.toLowerCase();
  const overs = teams.flatMap(({ score }) =>
    [...(score ?? "").matchAll(/\(([\d.]+)\)/g)].map(([, each]) => Number(each)),
  );
  if (kind === "test") return "Test";
  if (overs.some((each) => each > 50)) return "";
  if (kind !== "odi" && overs.some((each) => each > 20)) return "One-day";
  return kind.toUpperCase();
}

const codeOf = (name: string) => name.slice(0, 3).toUpperCase();
const capital = (name: string) => name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
/** The provider says 18.3 for 18 overs and three balls. */
const scoreText = ({ r, w, o }: { r: number; w: number; o: number }) => `${r}/${w} (${o})`;

/** Which team batted in each innings. -1 when the provider names nobody we know. */
function battedBy(match: Pick<CurrentMatch, "teams" | "score">): number[] {
  const order = match.score.map(({ inning }) =>
    match.teams.findIndex((name) => inning.toLowerCase().startsWith(name.toLowerCase())),
  );
  // The provider sometimes names one side for both innings. The second innings is always the other side's.
  if (match.teams.length === 2 && order.length === 2 && order[0] === order[1] && order[0] !== -1)
    order[1] = 1 - order[0]!;
  return order;
}

function toWorldMatch(match: CurrentMatch): WorldMatch {
  // "India vs Australia, 3rd T20I, Australia tour of India, 2026": the league follows the second comma.
  const [title = match.name, occasion = "", ...league] = match.name.split(", ");
  const order = battedBy(match);
  const teams = match.teams.map((name, team) => {
    const innings = match.score.filter((_, index) => order[index] === team);
    return {
      name,
      code: match.teamInfo.find((each) => each.name === name)?.shortname ?? codeOf(name),
      score: innings.map(scoreText).join(" & ") || null,
    };
  });
  // "Won by 3 runs" is only clear when the side that batted first is at the top.
  if (order[0] === 1) teams.reverse();
  return {
    id: match.id,
    league: league.join(", ") || occasion || "Other matches",
    title: league.length > 0 ? `${title}, ${occasion}` : title,
    status: match.status,
    venue: match.venue,
    stage: match.matchEnded ? "finished" : match.matchStarted ? "live" : "upcoming",
    ...commonOf(match.teams, match.dateTimeGMT, match.name),
    format: formatOf(match.matchType, teams),
    seriesId: match.series_id,
    teams,
  };
}

function toCard(
  innings: z.output<typeof scorecard>["scorecard"][number],
  match: z.output<typeof scorecard>,
  index: number,
): InningsCard {
  const total = match.score.find(({ inning }) => inning === innings.inning) ?? match.score[index];
  const team = match.teams[battedBy(match)[index] ?? -1];
  return {
    title: team ?? (capital(innings.inning.replace(/ Inning.*$/i, "")) || `Innings ${index + 1}`),
    score: total ? scoreText(total) : "",
    extras: innings.extras?.r ?? null,
    batting: innings.batting
      .filter(({ batsman }) => batsman)
      .map((row) => ({
        ...{ playerId: null, name: row.batsman, how: row["dismissal-text"] || "not out" },
        ...{ runs: row.r, balls: row.b, fours: row["4s"], sixes: row["6s"] },
      })),
    bowling: innings.bowling
      .filter(({ bowler }) => bowler)
      .map((row) => ({
        ...{ playerId: null, name: row.bowler, overs: String(row.o) },
        ...{ maidens: row.m, runs: row.r, wickets: row.w },
      })),
  };
}
