import { z } from "zod";
import { battingAverage, economyRate, type PlayerRecord } from "@krikbuzz/shared";
import type { Count, StatsService } from "../stats/service";
import { listOf, plural } from "./askWords";
import { FORECASTS, ORDERS, simplify } from "./askRouter";

/**
 * Questions about real cricket: "How many runs has Kohli made in the IPL?". They are answered from the real
 * matches that the importer stored. As with the match itself, every number comes from the database, and a
 * model may only choose what to look up.
 */

const LEAGUES = ["t20i-men", "odi-men", "ipl", "t20i-women", "odi-women", "wpl"] as const;
type League = (typeof LEAGUES)[number];
const WHATS = [
  ...["runs", "wickets", "sixes", "fours", "hundreds", "fifties", "highest", "matches"],
  ...["average", "strike_rate", "economy", "best_bowling", "summary"],
] as const;
type What = Count | "average" | "strike_rate" | "economy" | "best_bowling" | "summary";
const league = z.enum(LEAGUES).optional();
const what = z.enum(WHATS as unknown as [What, ...What[]]);
const season = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^(19|20)\d\d$/))
  .optional();

/** The model sees these next to the functions for the match, and its choice is checked against them. */
export const RECORD_FUNCTIONS = {
  real_player: {
    description: "Real cricket: the career numbers of one real player, in one league or in all",
    args: z.object({ player: z.string(), what: what.default("summary"), league }),
  },
  real_most: {
    description:
      "Real cricket: which real player has the most of something in a league, in all years or in one",
    args: z.object({ what: what.default("runs"), league, season }),
  },
  real_ranking: {
    description: "Real cricket: the best team, batter, bowler or all-rounder of today, by our form rankings",
    args: z.object({ who: z.enum(["teams", "batters", "bowlers", "allRounders"]), league }),
  },
  real_team: {
    description: "Real cricket: how often a real team won, or its record against one other team",
    args: z.object({ team: z.string(), against: z.string().optional(), league }),
  },
  real_champion: {
    description: "Real cricket: who won a season of the IPL or the WPL",
    args: z.object({ league: z.enum(["ipl", "wpl"]), season }),
  },
};
export type RecordFunction = keyof typeof RECORD_FUNCTIONS;
export type RecordQuery = {
  [Name in RecordFunction]: { name: Name; args: z.output<(typeof RECORD_FUNCTIONS)[Name]["args"]> };
}[RecordFunction];

// ---------------------------------------------------------------------------
// From words to a query
// ---------------------------------------------------------------------------

/** These words are about all matches of a player or a team, never about the one on this page. */
const BEYOND =
  /\b(ipl|wpl|t20is?|t20 internationals?|odis?|one[- ]days?|internationals?|test (cricket|matches|runs)|careers?|all[- ]time|ever|history|records?|rank(ed|ings?)?|number (1|one)|head to head|world number)\b/;
/** Cricsheet has initials, so a first name alone finds nobody. */
const NICKNAMES: Record<string, string> = {
  ...{ virat: "virat kohli", rohit: "rohit sharma", sachin: "sachin tendulkar", dhoni: "ms dhoni" },
  ...{ mahi: "ms dhoni", msd: "ms dhoni", hardik: "hardik pandya", jasprit: "jasprit bumrah" },
  ...{ surya: "suryakumar yadav", suryakumar: "suryakumar yadav", sky: "suryakumar yadav" },
  ...{ rishabh: "rishabh pant", shubman: "shubman gill", smriti: "smriti mandhana" },
  ...{ harmanpreet: "harmanpreet kaur", shafali: "shafali verma", jemimah: "jemimah rodrigues" },
  ...{ babar: "babar azam", abd: "ab de villiers", gayle: "ch gayle", yuvi: "yuvraj singh" },
};
/** Other names of teams. A code counts only when that team is in our data. */
const TEAM_NAMES: Record<string, string[]> = {
  "Chennai Super Kings": ["csk", "chennai"],
  "Mumbai Indians": ["mi", "mumbai"],
  "Royal Challengers Bengaluru": ["rcb", "bangalore", "bengaluru"],
  "Kolkata Knight Riders": ["kkr", "kolkata"],
  "Sunrisers Hyderabad": ["srh", "hyderabad", "sunrisers"],
  "Rajasthan Royals": ["rr", "rajasthan"],
  "Delhi Capitals": ["dc", "delhi"],
  "Punjab Kings": ["pbks", "punjab"],
  "Gujarat Titans": ["gt", "gujarat"],
  "Lucknow Super Giants": ["lsg", "lucknow"],
  India: ["ind"],
  Pakistan: ["pak"],
  Australia: ["aus", "aussies"],
  England: ["eng"],
  "New Zealand": ["nz", "kiwis"],
  "South Africa": ["sa", "proteas"],
  "West Indies": ["wi", "windies"],
  "Sri Lanka": ["sl"],
  Bangladesh: ["ban"],
  Afghanistan: ["afg"],
};
const THINGS: [RegExp, What][] = [
  [/\bstrike rate\b/, "strike_rate"],
  [/\bbest (bowling|figures)\b|\bbowling figures\b/, "best_bowling"],
  [/\baverages?\b/, "average"],
  [/\beconomy\b/, "economy"],
  [/\b(highest|best|top) (individual )?(score|innings|knock)\b/, "highest"],
  [/\b(centur(y|ies)|hundreds?|100s|tons?)\b/, "hundreds"],
  [/\b(fift(y|ies)|half[- ]centur(y|ies)|50s)\b/, "fifties"],
  [/\b(six(es)?|6s)\b/, "sixes"],
  [/\b(fours?|4s)\b/, "fours"],
  [/\bwickets?\b|\bwicket[- ]taker\b/, "wickets"],
  [/\bruns?\b|\bscor(e|ed|er)\b/, "runs"],
  [/\bhow many (matches|games|t20is?|odis?)\b|\bmatches\b|\bcaps\b/, "matches"],
];
/** Everything around a name in a question. What is left over has to be the name. */
const FILLER = new Set(
  `a an the of in on at by for from to with and or is are was were be been has have had do does did can could tell show
  give me us about please what which who whom whose when where how many much few number total overall so far now today
  current currently latest his her their he she they it its this that all time ever history record records career stats
  statistics stat numbers profile runs run wickets wicket sixes six fours four hundreds hundred centuries century fifties
  fifty half ton tons score scores scored scoring scorer highest best top most made make makes hit hits hitting taken
  takes take took got get gets average averages strike rate economy bowling batting figures batter batsman bowler player
  players cricketer all-rounder allrounder rounder innings knock individual match matches game games played play plays
  won win wins lost cricket format ranking rankings rank ranked world caps cap know see hey hi yaar bhai bro men mens
  men's women womens women's male female international internationals one day days t20 t20i t20is odi odis ipl wpl league
  s i ki ka ke ko ne kitne kitna kya hai hain batao aur mein me kaun full what's who's whats whos good between against
  versus vs v head since year season overs total`.split(/\s+/),
);

/** Null when the words do not clearly ask about real cricket. */
export async function readRecordQuery(stats: StatsService, question: string): Promise<RecordQuery | null> {
  const text = simplify(question).replace(/[?!.,"]+/g, " ");
  if ([...ORDERS, ...FORECASTS].some((pattern) => pattern.test(text))) return null;
  const has = (pattern: RegExp) => pattern.test(text);
  const words = text.match(/[\p{L}\p{N}'-]+/gu) ?? [];

  const isWomen = has(/\bwom[ae]n|\bfemale\b/);
  const found: League | undefined = has(/\bipl\b/)
    ? "ipl"
    : has(/\bwpl\b/)
      ? "wpl"
      : has(/\bodis?\b|\bone[- ]days?\b/)
        ? isWomen
          ? "odi-women"
          : "odi-men"
        : has(/\bt20(is?)?\b/)
          ? isWomen
            ? "t20i-women"
            : "t20i-men"
          : undefined;
  const year = /\b((?:19|20)\d\d)\b/.exec(text)?.[1];
  const thing = THINGS.find(([pattern]) => pattern.test(text))?.[1];

  if (found && (found === "ipl" || found === "wpl") && year && has(/\bwho won\b|\bchampions?\b|\bwinners?\b/))
    return { name: "real_champion", args: { league: found, season: year } };

  const [team, other] = await teamsIn(stats, text);
  if (team && other) return { name: "real_team", args: { team, against: other, league: found } };

  const isRanking = has(
    /\brank(ed|ings?)?\b|\bnumber (1|one)\b|\b(best|top) (team|side|batters?|batsman|batsmen|bowlers?|all[- ]?rounders?)\b/,
  );
  const isMost = has(/\b(most|highest|top|leading|maximum)\b/) && thing;
  const rest = words
    .map((word) => word.replace(/'s$/, ""))
    .filter((word) => !FILLER.has(word) && !/^\d/.test(word));

  if (rest.length === 0) {
    if (isRanking && (found || has(BEYOND)) && !has(/\b(scorer|wicket[- ]taker)\b/)) {
      const who = has(/\ball[- ]?rounders?\b/)
        ? "allRounders"
        : has(/\bbowlers?\b/)
          ? "bowlers"
          : has(/\bbat(ter|sman|smen|ters|ting)\b/)
            ? "batters"
            : "teams";
      return { name: "real_ranking", args: { who, league: found } };
    }
    if (isMost && (found || has(BEYOND)))
      return { name: "real_most", args: { what: thing, league: found, season: year } };
    return null;
  }

  if (team && has(/\b(won|win|wins|lost|record|matches|games)\b/))
    return { name: "real_team", args: { team, league: found } };
  // A name alone is no question about numbers, and most words in a language are also somebody's surname.
  if (rest.length > 3 || team || (!thing && !has(BEYOND) && !has(/\b(stats|statistics|profile|who is)\b/)))
    return null;
  const name = rest.length === 1 ? (NICKNAMES[rest[0]!] ?? rest[0]!) : rest.join(" ");
  if (!(await stats.findPlayer(name))) return null;
  return { name: "real_player", args: { player: name, what: thing ?? "summary", league: found } };
}

/** True when a question can only be about more than this match. */
export const isBeyondThisMatch = (question: string) => BEYOND.test(simplify(question));

const THIS_MATCH = /\b(this|the current|today'?s?) (match|game|innings)\b|\b(today|tonight|aaj|right now)\b/;

/** True when a question is about this match and nothing else, so a career or another match is no answer. */
export const isOnlyThisMatch = (question: string) =>
  THIS_MATCH.test(simplify(question)) && !isBeyondThisMatch(question);

/** The real teams that a text names, in its order. */
async function teamsIn(stats: StatsService, text: string): Promise<string[]> {
  const known = [...(await stats.teams()).values()];
  return known
    .flatMap((name) => {
      const at = [name.toLowerCase(), ...(TEAM_NAMES[name] ?? [])].map((each) =>
        ` ${text} `.search(new RegExp(`[^\\p{L}]${each}[^\\p{L}]`, "u")),
      );
      const first = Math.min(...at.filter((position) => position >= 0));
      return Number.isFinite(first) ? [{ name, first }] : [];
    })
    .sort((a, b) => a.first - b.first)
    .map(({ name }) => name);
}

// ---------------------------------------------------------------------------
// From a query to a sentence
// ---------------------------------------------------------------------------

const count = (value: number) => value.toLocaleString("en-US");
const dayOf = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    ...{ day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  });
/** "in the IPL", "in men's ODIs" */
const inLeague = (name: string) => (/^[A-Z]{3}$/.test(name) ? `in the ${name}` : `in ${lower(name)}`);
const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
const noun: Record<Count, [one: string, many: string]> = {
  runs: ["run", "runs"],
  wickets: ["wicket", "wickets"],
  sixes: ["six", "sixes"],
  fours: ["four", "fours"],
  hundreds: ["hundred", "hundreds"],
  fifties: ["fifty", "fifties"],
  highest: ["run", "runs"],
  matches: ["match", "matches"],
};
const some = (value: number, kind: Count) => `${count(value)} ${noun[kind][value === 1 ? 0 : 1]}`;

/** The answer, or null when our matches cannot answer this. */
export async function answerFromRecords(stats: StatsService, query: RecordQuery): Promise<string | null> {
  const { isReady, competitions } = await stats.overview();
  if (!isReady) return null;
  const infoOf = (id: string) => competitions.find((each) => each.id === id);
  const upTo = competitions
    .map(({ to }) => to)
    .sort()
    .at(-1)!;
  const source = `Counted from Cricsheet, up to ${dayOf(upTo)}.`;

  if (query.name === "real_player") {
    const { player, what, league } = query.args;
    const person = await stats.findPlayer(player);
    const page = person && (await stats.player(person.id));
    if (!page) return null;
    const who = `${page.name} (${page.team})`;
    const wanted = league && infoOf(league)?.name;
    const records = wanted ? page.records.filter(({ competition }) => competition === wanted) : page.records;
    if (records.length === 0)
      return `We have no match of ${who}${wanted ? ` ${inLeague(wanted)}` : ""}. ${source}`;
    const parts = records.flatMap((record) => {
      const value = valueOf(record, what);
      return value ? [`${value} ${inLeague(record.competition)}`] : [];
    });
    if (parts.length === 0) return null;
    return `${who}: ${what === "summary" ? parts.join(". ") : listOf(parts)}. ${source} It lacks a few matches, so official totals can be higher.`;
  }

  if (query.name === "real_most") {
    const { what, league = "t20i-men", season } = query.args;
    if (!(what in noun)) return null;
    const kind = what as Count;
    const info = infoOf(league);
    if (!info) return null;
    const [first, ...others] = await stats.best(league, season ?? null, kind);
    if (!first) return `We have no matches ${inLeague(info.name)} from ${season}.`;
    const when = season ? ` ${season}` : "";
    const next = others.slice(0, 2).map(({ name, value }) => `${name} (${count(value)})`);
    const title = kind === "highest" ? "has the highest score" : `has the most ${noun[kind][1]}`;
    return `${first.name} ${title} ${inLeague(info.name)}${when}: ${count(first.value)}. Next: ${listOf(next)}. ${source}`;
  }

  if (query.name === "real_ranking") {
    const { who, league = "t20i-men" } = query.args;
    const rankings = await stats.rankings(league);
    const list = rankings?.[who].slice(0, 3) ?? [];
    if (!rankings || list.length === 0) return null;
    const one = { teams: "team", batters: "batter", bowlers: "bowler", allRounders: "all-rounder" }[who];
    const names = list.map(({ name, rating }) => `${name} (${Math.round(rating)})`);
    const others = names.length > 1 ? ` Next: ${listOf(names.slice(1))}.` : "";
    return `${names[0]} is the top ${one} ${inLeague(rankings.competition.name)} by our own form rankings, which are not the ICC's.${others} ${source}`;
  }

  if (query.name === "real_champion") {
    const { league, season } = query.args;
    const info = infoOf(league);
    const year = season ?? info?.to.slice(0, 4);
    const final = year ? await stats.final(league, year) : null;
    const winner = final?.teams.find(({ isWinner }) => isWinner)?.name;
    if (!final || !winner)
      return `We have no final of the ${info?.name ?? league} ${year ?? ""} in our records.`;
    return `${winner} won the last match of the ${info!.name} ${year}, on ${dayOf(final.date)}: ${final.result}. ${source}`;
  }

  const [team, against] = await Promise.all(
    [query.args.team, query.args.against].map(
      async (name) => name && (await teamsIn(stats, name.toLowerCase()))[0],
    ),
  );
  if (!team) return null;
  const { league } = query.args;
  const info = league && infoOf(league);
  if (against && against !== team) {
    const meetings = await stats.meetings(team, against, league ?? null);
    const where = info ? ` ${inLeague(info.name)}` : "";
    if (meetings.length === 0) return `${team} and ${against} have not met${where} in our records.`;
    const wins = (name: string) =>
      meetings.filter(({ teams }) => teams.some((each) => each.name === name && each.isWinner)).length;
    const [a, b, last] = [wins(team), wins(against), meetings[0]!];
    const open = meetings.length - a - b;
    return `${team} and ${against} have met ${plural(meetings.length, "time")}${where}. ${team} won ${a}, ${against} won ${b}${open ? `, and ${open} had no winner` : ""}. The latest was on ${dayOf(last.date)}: ${last.result}. ${source}`;
  }
  const page = await stats.team([...(await stats.teams())].find(([, name]) => name === team)![0]);
  const rows = page?.competitions.filter(({ name }) => !info || name === info.name) ?? [];
  if (rows.length === 0) return `We have no match of ${team}${info ? ` ${inLeague(info.name)}` : ""}.`;
  const parts = rows.map(({ name, played, won }) => `${count(won)} of ${count(played)} ${inLeague(name)}`);
  return `${team} have won ${listOf(parts)}. ${source}`;
}

function valueOf({ matches, batting, bowling }: PlayerRecord, what: What): string | null {
  const average = battingAverage(batting);
  const rate = batting.balls > 0 ? ((batting.runs / batting.balls) * 100).toFixed(1) : null;
  const economy = economyRate(bowling);
  switch (what) {
    case "runs":
    case "sixes":
    case "fours":
    case "hundreds":
    case "fifties":
      return some(batting[what], what);
    case "wickets":
      return some(bowling.wickets, "wickets");
    case "matches":
      return some(matches, "matches");
    case "highest":
      return batting.innings > 0
        ? `a highest score of ${batting.highest}${batting.isHighestNotOut ? " not out" : ""}`
        : null;
    case "average":
      return average && `a batting average of ${average}`;
    case "strike_rate":
      return rate && `a strike rate of ${rate}`;
    case "economy":
      return economy && `an economy of ${economy}`;
    case "best_bowling":
      return bowling.best && `best bowling of ${bowling.best}`;
    case "summary": {
      const bat =
        batting.runs > 0 && `${some(batting.runs, "runs")}${average ? ` at an average of ${average}` : ""}`;
      const bowl = bowling.wickets > 0 && some(bowling.wickets, "wickets");
      // The better half first, so that a bowler is not introduced by his batting.
      const isBowler = bowling.wickets * 20 > batting.runs;
      const both = (isBowler ? [bowl, bat] : [bat, bowl]).filter(Boolean).join(" and ");
      return `${some(matches, "matches")}${both ? `, ${both},` : ""}`;
    }
  }
}
