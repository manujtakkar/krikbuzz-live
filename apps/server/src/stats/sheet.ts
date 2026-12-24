import { z } from "zod";
import type { gameLines, games } from "../db/schema";

/** What we need from one file of Cricsheet. The format is described at https://cricsheet.org/format/json/. */
const delivery = z.object({
  batter: z.string(),
  bowler: z.string(),
  non_striker: z.string(),
  runs: z.object({
    batter: z.number(),
    extras: z.number(),
    total: z.number(),
    non_boundary: z.boolean().optional(),
  }),
  extras: z.object({ wides: z.number(), noballs: z.number() }).partial().optional(),
  wickets: z
    .array(
      z.object({
        player_out: z.string(),
        kind: z.string(),
        fielders: z.array(z.object({ name: z.string().optional() })).optional(),
      }),
    )
    .optional(),
});
const sheet = z.object({
  info: z.object({
    dates: z.array(z.string()).min(1),
    gender: z.string(),
    match_type: z.string(),
    team_type: z.string(),
    season: z.coerce.string(),
    venue: z.string().default(""),
    teams: z.array(z.string()).length(2),
    event: z
      .object({ name: z.string(), stage: z.string().optional(), match_number: z.number().optional() })
      .optional(),
    players: z.record(z.string(), z.array(z.string())),
    registry: z.object({ people: z.record(z.string(), z.string()) }),
    outcome: z.object({
      winner: z.string().optional(),
      by: z.object({ runs: z.number(), wickets: z.number() }).partial().optional(),
      result: z.string().optional(),
      method: z.string().optional(),
      eliminator: z.string().optional(),
      bowl_out: z.string().optional(),
    }),
  }),
  innings: z
    .array(
      z.object({
        team: z.string(),
        super_over: z.boolean().optional(),
        penalty_runs: z.object({ pre: z.number(), post: z.number() }).partial().optional(),
        overs: z.array(z.object({ deliveries: z.array(delivery) })).default([]),
      }),
    )
    .default([]),
});
type Sheet = z.output<typeof sheet>;

export interface CompetitionInfo {
  id: string;
  name: string;
  /** Files with every match so far. The files of the last 30 days keep them up to date. */
  file: string;
  isWomen: boolean;
  overs: 20 | 50;
}

export const COMPETITIONS: CompetitionInfo[] = [
  { id: "t20i-men", name: "Men's T20Is", file: "t20s_male_json.zip", isWomen: false, overs: 20 },
  { id: "odi-men", name: "Men's ODIs", file: "odis_male_json.zip", isWomen: false, overs: 50 },
  { id: "ipl", name: "IPL", file: "ipl_json.zip", isWomen: false, overs: 20 },
  { id: "t20i-women", name: "Women's T20Is", file: "t20s_female_json.zip", isWomen: true, overs: 20 },
  { id: "odi-women", name: "Women's ODIs", file: "odis_female_json.zip", isWomen: true, overs: 50 },
  { id: "wpl", name: "WPL", file: "wpl_json.zip", isWomen: true, overs: 20 },
];
export const RECENT_FILE = "recently_played_30_json.zip";

function competitionOf({ info }: Sheet): CompetitionInfo | undefined {
  const isWomen = info.gender === "female";
  const id =
    info.team_type === "international"
      ? /^I?T20$/.test(info.match_type)
        ? "t20i"
        : info.match_type === "ODI"
          ? "odi"
          : ""
      : info.event?.name === "Indian Premier League"
        ? "ipl"
        : info.event?.name === "Women's Premier League"
          ? "wpl"
          : "";
  return COMPETITIONS.find(
    (each) => (each.id === id || each.id.startsWith(`${id}-`)) && id !== "" && each.isWomen === isWomen,
  );
}

/** One side under its present name, so that its history stays together. */
const RENAMED: Record<string, string> = {
  "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
  "Delhi Daredevils": "Delhi Capitals",
  "Kings XI Punjab": "Punjab Kings",
  "Rising Pune Supergiants": "Rising Pune Supergiant",
};
const NOT_THE_BOWLER = new Set([
  "run out",
  "retired out",
  "obstructing the field",
  "hit the ball twice",
  "handled the ball",
  "timed out",
]);
const NOT_OUT = new Set(["retired hurt", "retired not out"]);

export interface ReadGame {
  game: typeof games.$inferInsert;
  lines: (typeof gameLines.$inferInsert)[];
  people: { id: string; name: string; team: string; lastPlayed: string }[];
}

/** Null for a match that belongs to none of our competitions, or that has another shape than expected. */
export function readSheet(id: string, source: string): ReadGame | null {
  const parsed = sheet.safeParse(JSON.parse(source));
  if (!parsed.success) return null;
  const { info, innings } = parsed.data;
  const competition = competitionOf(parsed.data);
  if (!competition) return null;

  const teamName = (name: string) => `${RENAMED[name] ?? name}${competition.isWomen ? " Women" : ""}`;
  const idOf = (name: string) => info.registry.people[name] ?? null;
  const [teamA, teamB] = info.teams.map(teamName) as [string, string];
  const lines = new Map<string, typeof gameLines.$inferInsert>();
  const lineOf = (number: number, name: string, team: string) => {
    const playerId = idOf(name);
    // Without an identifier, two players of the same name would become one.
    if (!playerId) return null;
    const key = `${number}:${playerId}`;
    const line = lines.get(key) ?? {
      ...{ gameId: id, innings: number, playerId, team, batted: null, bowled: null },
      ...{ runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, how: null },
      ...{ bowlBalls: 0, bowlRuns: 0, wickets: 0, maidens: 0 },
    };
    lines.set(key, line);
    return line;
  };

  const totals = innings
    .filter((each) => !each.super_over)
    .map((each, index) => {
      const number = index + 1;
      const batting = teamName(each.team);
      const bowling = batting === teamA ? teamB : teamA;
      let [batters, bowlers] = [0, 0];
      const total = { team: batting, runs: 0, wickets: 0, balls: 0, extras: 0 };
      const penalty = (each.penalty_runs?.pre ?? 0) + (each.penalty_runs?.post ?? 0);
      total.runs = total.extras = penalty;
      const batterLine = (name: string) => {
        const line = lineOf(number, name, batting);
        if (line) line.batted ??= ++batters;
        return line;
      };
      for (const { deliveries } of each.overs) {
        const spell = new Map<string, { balls: number; runs: number }>();
        for (const ball of deliveries) {
          const wide = ball.extras?.wides ?? 0;
          const noBall = ball.extras?.noballs ?? 0;
          const isLegal = wide === 0 && noBall === 0;
          total.runs += ball.runs.total;
          total.extras += ball.runs.extras;
          if (isLegal) total.balls += 1;

          const striker = batterLine(ball.batter);
          batterLine(ball.non_striker);
          if (striker) {
            striker.runs! += ball.runs.batter;
            if (wide === 0) striker.balls! += 1;
            if (ball.runs.batter === 4 && !ball.runs.non_boundary) striker.fours! += 1;
            if (ball.runs.batter === 6 && !ball.runs.non_boundary) striker.sixes! += 1;
          }
          const bowler = lineOf(number, ball.bowler, bowling);
          const given = ball.runs.batter + wide + noBall;
          if (bowler) {
            bowler.bowled ??= ++bowlers;
            bowler.bowlRuns! += given;
            if (isLegal) bowler.bowlBalls! += 1;
          }
          const own = spell.get(ball.bowler) ?? { balls: 0, runs: 0 };
          spell.set(ball.bowler, { balls: own.balls + Number(isLegal), runs: own.runs + given });

          for (const wicket of ball.wickets ?? []) {
            const out = batterLine(wicket.player_out);
            const isOut = !NOT_OUT.has(wicket.kind);
            if (out) {
              out.isOut = isOut;
              out.how = howOut(wicket, ball.bowler);
            }
            if (!isOut) continue;
            total.wickets += 1;
            if (bowler && !NOT_THE_BOWLER.has(wicket.kind)) bowler.wickets! += 1;
          }
        }
        for (const [name, { balls, runs }] of spell) {
          const bowler = balls >= 6 && runs === 0 ? lineOf(number, name, bowling) : null;
          if (bowler) bowler.maidens! += 1;
        }
      }
      return total;
    });

  const date = info.dates[0]!;
  const people: ReadGame["people"] = [];
  const played = new Set([...lines.values()].map(({ playerId }) => playerId));
  for (const [side, names] of Object.entries(info.players)) {
    for (const name of names) {
      const playerId = idOf(name);
      if (!playerId) continue;
      people.push({ id: playerId, name, team: teamName(side), lastPlayed: date });
      // Somebody who neither batted nor bowled still played this match.
      if (!played.has(playerId)) lineOf(0, name, teamName(side));
    }
  }

  const { outcome } = info;
  const winner = outcome.winner ?? outcome.eliminator ?? outcome.bowl_out;
  const { stage, match_number: number } = info.event ?? {};
  return {
    game: {
      ...{ id, competition: competition.id, season: info.season, date, venue: info.venue, teamA, teamB },
      event: [info.event?.name, stage ?? (number ? `match ${number}` : "")].filter(Boolean).join(", "),
      winner: winner ? teamName(winner) : null,
      isTie: outcome.result === "tie",
      result: resultOf(outcome, winner && teamName(winner)),
      innings: totals,
    },
    lines: [...lines.values()],
    people,
  };
}

function howOut(wicket: { kind: string; fielders?: { name?: string }[] }, bowler: string): string {
  const fielder = wicket.fielders?.[0]?.name ?? "substitute";
  switch (wicket.kind) {
    case "bowled":
      return `b ${bowler}`;
    case "caught":
      return `c ${fielder} b ${bowler}`;
    case "caught and bowled":
      return `c and b ${bowler}`;
    case "lbw":
      return `lbw b ${bowler}`;
    case "stumped":
      return `st ${fielder} b ${bowler}`;
    case "run out":
      return wicket.fielders?.[0]?.name ? `run out (${fielder})` : "run out";
    case "hit wicket":
      return `hit wicket b ${bowler}`;
    default:
      return wicket.kind;
  }
}

function resultOf(outcome: Sheet["info"]["outcome"], winner: string | undefined): string {
  const method = outcome.method ? ` (${outcome.method})` : "";
  if (outcome.result === "tie")
    return winner
      ? `Tied. ${winner} won the ${outcome.bowl_out ? "bowl-out" : "Super Over"}`
      : `Match tied${method}`;
  if (!winner) return outcome.result === "draw" ? "Match drawn" : "No result";
  const { runs, wickets } = outcome.by ?? {};
  const margin = runs
    ? ` by ${runs} run${runs === 1 ? "" : "s"}`
    : wickets
      ? ` by ${wickets} wicket${wickets === 1 ? "" : "s"}`
      : "";
  return `${winner} won${margin}${method}`;
}
