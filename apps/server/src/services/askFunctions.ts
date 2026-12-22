import { and, desc, eq, isNotNull, max } from "drizzle-orm";
import { z } from "zod";
import {
  ALL_PLAYERS,
  chaseEquation,
  currentInnings,
  describeDismissal,
  formatOvers,
  getPlayer,
  getTeam,
  runRate,
  strikeRate,
  totalExtras,
  type InningsState,
  type MatchState,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { balls } from "../db/schema";
import { topBatter, topBowler } from "./inningsSummary";
import { toBallMessage, type MatchRow } from "./matches";

/** What every function may read: the snapshot, and the ball log of the current round. */
interface Context {
  db: Db;
  match: MatchRow;
  state: MatchState;
}

interface AskFunction<T extends z.ZodType> {
  description: string;
  args: T;
  /** Reads real data and writes the sentence. No model is involved. */
  run(context: Context, args: z.output<T>): string | Promise<string>;
}

const define = <T extends z.ZodType>(definition: AskFunction<T>) => definition;

const none = z.object({});
const player = z.object({
  player: z.string().refine((name) => findPlayer(name) !== null, "is not playing in this match"),
});

/** The whole list of things that can be asked. The model may pick from it and nothing else. */
export const ASK_FUNCTIONS = {
  current_score: define({
    description: "Current score, wickets, overs, who is batting, or the result",
    args: none,
    run: ({ state }) => {
      const innings = currentInnings(state);
      if (state.result) {
        return `${state.result.text}. ${state.innings.map(scoreLine).join("; ")}.`;
      }
      const chase = state.target === null ? "" : ` They are chasing ${state.target}.`;
      const [striker, other] = [innings.strikerId, innings.nonStrikerId].map((id) => batterLine(innings, id));
      return `${scoreLine(innings)}. ${striker} and ${other} are batting.${chase}`;
    },
  }),
  run_rate: define({
    description: "Current run rate",
    args: none,
    run: ({ state }) => {
      const innings = currentInnings(state);
      const rate = runRate(innings.runs, innings.legalBalls).toFixed(2);
      return `${teamName(innings)} are scoring at ${rate} runs an over (${scoreLine(innings)}).`;
    },
  }),
  required_rate: define({
    description: "Runs, balls and run rate needed to win the chase",
    args: none,
    run: ({ state }) => {
      if (state.result) return `The match is over: ${state.result.text}.`;
      const chase = chaseEquation(state);
      if (!chase) return "This is the first innings, so there is no target yet.";
      const team = teamName(currentInnings(state));
      return `${team} need ${plural(chase.runs, "run")} from ${plural(chase.balls, "ball")}, at ${chase.rate.toFixed(2)} an over.`;
    },
  }),
  top_scorer: define({
    description: "Batter with the most runs in this match",
    args: none,
    run: ({ state }) => {
      const best = state.innings
        .map((innings) => ({ innings, card: topBatter(innings) }))
        .sort((a, b) => b.card.runs - a.card.runs || a.card.balls - b.card.balls)[0]!;
      if (best.card.runs === 0) return "Nobody has scored a run yet.";
      return `${getPlayer(best.card.playerId).name} is the top scorer with ${best.card.runs} off ${plural(best.card.balls, "ball")} for ${teamName(best.innings)}.`;
    },
  }),
  top_wicket_taker: define({
    description: "Bowler with the most wickets in this match",
    args: none,
    run: ({ state }) => {
      const best = state.innings
        .filter((innings) => innings.bowlers.length > 0)
        .map((innings) => ({ innings, card: topBowler(innings) }))
        .sort((a, b) => b.card.wickets - a.card.wickets || a.card.runs - b.card.runs)[0];
      if (!best || best.card.wickets === 0) return "No bowler has taken a wicket yet.";
      return `${getPlayer(best.card.playerId).name} has the most wickets: ${best.card.wickets} for ${best.card.runs} in ${formatOvers(best.card.legalBalls)} overs.`;
    },
  }),
  batter_stats: define({
    description: "Runs, balls, boundaries, strike rate and dismissal of one player",
    args: player,
    run: ({ state }, args) => {
      const { id, name } = findPlayer(args.player)!;
      const innings = state.innings.find((each) => each.batters.some((card) => card.playerId === id));
      const card = innings?.batters.find((each) => each.playerId === id);
      if (!card || card.status === "yet_to_bat") return `${name} has not batted in this match yet.`;
      const rate = strikeRate(card.runs, card.balls).toFixed(1);
      return `${name} has ${card.runs} off ${plural(card.balls, "ball")} with ${plural(card.fours, "four")} and ${plural(card.sixes, "six", "sixes")}, strike rate ${rate} (${describeDismissal(card)}).`;
    },
  }),
  bowler_stats: define({
    description: "Overs, runs, wickets and economy of one player",
    args: player,
    run: ({ state }, args) => {
      const { id, name } = findPlayer(args.player)!;
      const card = state.innings.flatMap((innings) => innings.bowlers).find((each) => each.playerId === id);
      if (!card) return `${name} has not bowled in this match yet.`;
      return `${name} has ${plural(card.wickets, "wicket")} for ${plural(card.runs, "run")} in ${formatOvers(card.legalBalls)} overs, economy ${runRate(card.runs, card.legalBalls).toFixed(2)}.`;
    },
  }),
  extras: define({
    description: "Extras: wides, no-balls, byes and leg-byes",
    args: none,
    run: ({ state }) =>
      state.innings
        .map((innings) => {
          const { wides, noBalls, byes, legByes } = innings.extras;
          return `${teamName(innings)} have received ${plural(totalExtras(innings), "extra")} (${plural(wides, "wide")}, ${plural(noBalls, "no-ball")}, ${plural(byes, "bye")}, ${plural(legByes, "leg-bye")}).`;
        })
        .join(" "),
  }),
  boundaries: define({
    description: "Number of fours and sixes hit by each team",
    args: none,
    run: ({ state }) =>
      state.innings
        .map((innings) => {
          const count = (key: "fours" | "sixes") =>
            innings.batters.reduce((total, card) => total + card[key], 0);
          return `${teamName(innings)} have hit ${plural(count("fours"), "four")} and ${plural(count("sixes"), "six", "sixes")}.`;
        })
        .join(" "),
  }),
  last_balls: define({
    description: "What happened on the last N balls (count 1 to 12)",
    args: z.object({ count: z.number().int().min(1).max(12).default(6) }),
    run: async ({ db, match }, { count }) => {
      const rows = await db.select().from(balls).where(inRound(match)).orderBy(desc(balls.seq)).limit(count);
      if (rows.length === 0) return "No ball has been bowled yet.";
      const recent = rows.reverse().map(toBallMessage);
      const runs = recent.reduce((total, ball) => total + ball.runs, 0);
      const wickets = recent.filter((ball) => ball.wicket).length;
      const labels = recent.map((ball) => (ball.label === "." ? "0" : ball.label)).join(", ");
      const span = recent.length === 1 ? "The last ball" : `The last ${recent.length} balls`;
      return `${span}: ${labels}. That is ${plural(runs, "run")} and ${plural(wickets, "wicket")}.`;
    },
  }),
  over_summary: define({
    description: "Runs and wickets in one over (over number 1 to 20, innings 1 or 2, default current)",
    args: z.object({
      over: z.number().int().min(1).max(20),
      innings: z.union([z.literal(1), z.literal(2)]).optional(),
    }),
    run: async ({ db, match, state }, { over, innings = state.currentInnings }) => {
      const where = and(inRound(match), eq(balls.innings, innings), eq(balls.over, over));
      const rows = (await db.select().from(balls).where(where).orderBy(balls.seq)).map(toBallMessage);
      if (rows.length === 0) return `Over ${over} of innings ${innings} has not been bowled.`;
      const runs = rows.reduce((total, ball) => total + ball.runs, 0);
      const wickets = rows.filter((ball) => ball.wicket).length;
      const labels = rows.map((ball) => (ball.label === "." ? "0" : ball.label)).join(", ");
      return `Over ${over} of innings ${innings}, bowled by ${rows[0]!.bowler}: ${labels}. ${plural(runs, "run")} and ${plural(wickets, "wicket")}.`;
    },
  }),
  last_wicket: define({
    description: "The most recent wicket: who got out, how, and to whom",
    args: none,
    run: async ({ db, match, state }) => {
      const [row] = await db
        .select()
        .from(balls)
        .where(and(inRound(match), isNotNull(balls.wicketKind)))
        .orderBy(desc(balls.seq))
        .limit(1);
      if (!row) return "No wicket has fallen in this match yet.";
      const ball = toBallMessage(row);
      const card = state.innings[ball.innings - 1]!.batters.find(
        (each) => each.playerId === row.playerOutId,
      )!;
      return `${ball.playerOut} was the last to go, for ${card.runs} (${describeDismissal(card)}), on ball ${ball.ballNumber} at ${ball.score.runs}/${ball.score.wickets}.`;
    },
  }),
  innings_comparison: define({
    description: "How the two innings compare at the same stage",
    args: none,
    run: async ({ db, match, state }) => {
      const [first, second] = state.innings;
      if (!second) return `Only the first innings has been played so far: ${scoreLine(first!)}.`;
      if (second.legalBalls === 0) {
        return `${scoreLine(first!)}. ${teamName(second)} have not faced a legal ball yet.`;
      }
      // The first innings after the same number of legal balls.
      const [then] = await db
        .select({ runs: max(balls.scoreRuns), wickets: max(balls.scoreWickets) })
        .from(balls)
        .where(
          and(
            inRound(match),
            eq(balls.innings, 1),
            eq(balls.scoreLegalBalls, Math.min(second.legalBalls, first!.legalBalls)),
          ),
        );
      return `${scoreLine(second)}. At the same stage ${teamName(first!)} were ${then!.runs}/${then!.wickets}, and they finished on ${first!.runs}/${first!.wickets}.`;
    },
  }),
};

export type AskFunctionName = keyof typeof ASK_FUNCTIONS;

/** Validates the arguments, whoever chose them, and runs the function. Null when they are not valid. */
export async function runAskFunction(
  name: string,
  args: unknown,
  db: Db,
  match: MatchRow,
): Promise<{ answer: string; source: AskFunctionName } | null> {
  if (!Object.hasOwn(ASK_FUNCTIONS, name)) return null;
  const source = name as AskFunctionName;
  const definition = ASK_FUNCTIONS[source] as AskFunction<z.ZodType>;
  const parsed = definition.args.safeParse(args ?? {});
  if (!parsed.success) return null;
  return { answer: await definition.run({ db, match, state: match.state }, parsed.data), source };
}

/** Finds a player in this match by full name, first name or surname. */
export function findPlayer(text: string) {
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  const nameParts = (name: string) => name.toLowerCase().split(" ");
  const full = ALL_PLAYERS.find((each) => nameParts(each.name).every((part) => words.has(part)));
  return full ?? ALL_PLAYERS.find((each) => nameParts(each.name).some((part) => words.has(part))) ?? null;
}

const inRound = (match: MatchRow) => and(eq(balls.matchId, match.id), eq(balls.round, match.round));
const teamName = (innings: InningsState) => getTeam(innings.battingTeamId).name;
const scoreLine = (innings: InningsState) =>
  `${teamName(innings)} ${innings.runs}/${innings.wickets} in ${formatOvers(innings.legalBalls)} overs`;

function batterLine(innings: InningsState, id: string): string {
  const card = innings.batters.find((each) => each.playerId === id)!;
  return `${getPlayer(id).name} (${card.runs} off ${card.balls})`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
