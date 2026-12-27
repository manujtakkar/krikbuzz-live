import { z } from "zod";
import {
  BALLS_PER_OVER,
  chaseEquation,
  currentInnings,
  describeDismissal,
  describeRecord,
  formatOvers,
  getPlayer,
  getTeam,
  MAX_WICKETS,
  OVERS_PER_INNINGS,
  runRate,
  strikeRate,
  totalExtras,
  type BallMessage,
  type InningsState,
  type MatchState,
  type WicketKind,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { countForm, countOnBalls } from "./askCount";
import {
  findPlayers,
  findTeam,
  infoOf,
  inningsOf,
  isPlayerHere,
  listOf,
  NOT_YET,
  overNumber,
  playerName,
  plural,
  scope,
  teamsOf,
  type Context,
  type Scope,
} from "./askWords";
import { topBatter, topBowler } from "./inningsSummary";
import { getRoundBalls, type MatchRow } from "./matches";

interface AskFunction<T extends z.ZodType> {
  /** Tells the model what this is for. */
  description: string;
  args: T;
  /** Reads real data and writes the sentence. No model is involved. */
  run(context: Context, args: z.output<T>): string | Promise<string>;
}

const define = <T extends z.ZodType>(definition: AskFunction<T>) => definition;
const none = z.object({});

/** The whole list of things that can be asked. The model may pick from it and nothing else. */
export const ASK_FUNCTIONS = {
  current_score: define({
    description: "Score, wickets, overs, who is batting, on strike or bowling now, or the result",
    args: z.object(scope),
    run: ({ state }, args) => {
      if (state.result) return `${state.result.text}. ${state.innings.map(scoreLine).join("; ")}.`;
      const now = currentInnings(state);
      if (!args.innings && !args.team) return liveLine(state, now);
      return perInnings(state, args, (innings) =>
        innings === now ? liveLine(state, now) : `${scoreLine(innings)}.`,
      );
    },
  }),
  score_in_overs: define({
    description:
      "The score after some overs (to: 10), or the runs and wickets in a part of the innings (from: 16, to: 20). The powerplay is overs 1 to 6",
    args: z.object({ from: overNumber.default(1), to: overNumber, ...scope }),
    run: ({ state }, { from, to, ...args }) =>
      perInnings(state, args, (innings) => {
        const team = teamName(innings);
        const overs = innings.overs.filter((each) => each.over >= from && each.over <= to);
        const last = overs.at(-1)?.over;
        if (!last || (from === 1 && innings.legalBalls < to * BALLS_PER_OVER)) {
          const start = innings.complete
            ? "did not bat that long. They finished on"
            : "have not batted that long yet. They are";
          return `${team} ${start} ${innings.runs}/${innings.wickets} after ${formatOvers(innings.legalBalls)} overs.`;
        }
        const total = (key: "runs" | "wickets") => overs.reduce((sum, each) => sum + each[key], 0);
        if (from === 1)
          return `After ${plural(to, "over")}, ${team} were ${total("runs")}/${total("wickets")}.`;
        const when = last === from ? `over ${from}` : `overs ${from} to ${last}`;
        return `In ${when}, ${team} made ${plural(total("runs"), "run")} and lost ${plural(total("wickets"), "wicket")}.`;
      }),
  }),
  what_is_left: define({
    description: "How many overs, balls and wickets are left in this innings, and who is still to bat",
    args: none,
    run: ({ state }) => {
      if (state.result) return `The match is over: ${state.result.text}.`;
      const innings = currentInnings(state);
      const waiting = innings.batters.filter((card) => card.status === "yet_to_bat").map(nameOf);
      const left = OVERS_PER_INNINGS * BALLS_PER_OVER - innings.legalBalls;
      return `${teamName(innings)} have ${formatOvers(left)} overs (${plural(left, "ball")}) and ${plural(MAX_WICKETS - innings.wickets, "wicket")} left. Still to bat: ${listOf(waiting) || "nobody"}.`;
    },
  }),
  run_rate: define({
    description: "Run rate now, or of one innings",
    args: z.object(scope),
    run: ({ state }, args) => {
      const chosen = args.innings || args.team ? args : { innings: state.currentInnings };
      return perInnings(state, chosen, (innings) => {
        const rate = runRate(innings.runs, innings.legalBalls).toFixed(2);
        const verb = innings.complete ? "scored" : "are scoring";
        return `${teamName(innings)} ${verb} at ${rate} runs an over (${scoreLine(innings)}).`;
      });
    },
  }),
  required_rate: define({
    description: "The target, and the runs, balls and run rate needed to win the chase",
    args: none,
    run: ({ state }) => {
      if (state.result) return `The match is over: ${state.result.text}.`;
      const chase = chaseEquation(state);
      if (!chase) return "This is the first innings, so there is no target yet.";
      const team = teamName(currentInnings(state));
      return `${team} need ${plural(chase.runs, "run")} from ${plural(chase.balls, "ball")}, at ${chase.rate.toFixed(2)} an over. The target is ${state.target}.`;
    },
  }),
  top_scorer: define({
    description: "Batter with the most runs, in the match, one innings or one team",
    args: z.object(scope),
    run: ({ state }, args) => {
      const best = inningsOf(state, args)
        .map((innings) => ({ innings, card: topBatter(innings) }))
        .sort((a, b) => b.card.runs - a.card.runs || a.card.balls - b.card.balls)[0];
      if (!best) return NOT_YET;
      if (best.card.runs === 0) return "Nobody has scored a run yet.";
      return `${nameOf(best.card)} is the top scorer with ${best.card.runs} off ${plural(best.card.balls, "ball")} for ${teamName(best.innings)}.`;
    },
  }),
  top_wicket_taker: define({
    description: "Bowler with the most wickets, in the match, one innings or one team",
    args: z.object(scope),
    run: ({ state }, args) => {
      const best = inningsOf(state, args, "bowling")
        .filter((innings) => innings.bowlers.length > 0)
        .map(topBowler)
        .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
      if (!best) return NOT_YET;
      if (best.wickets === 0) return "No bowler has taken a wicket yet.";
      return `${nameOf(best)} has the most wickets: ${best.wickets} for ${best.runs} in ${formatOvers(best.legalBalls)} overs.`;
    },
  }),
  best_rates: define({
    description: "Best strike rate of a batter, and best economy of a bowler",
    args: z.object({ ...scope, rate: z.enum(["strike rate", "economy"]).optional() }),
    run: ({ state }, args) => {
      const [batter] = inningsOf(state, args)
        .flatMap((innings) => innings.batters)
        .filter((card) => card.balls >= 10)
        .sort((a, b) => strikeRate(b.runs, b.balls) - strikeRate(a.runs, a.balls));
      const [bowler] = inningsOf(state, args, "bowling")
        .flatMap((innings) => innings.bowlers)
        .filter((card) => card.legalBalls >= BALLS_PER_OVER)
        .sort((a, b) => runRate(a.runs, a.legalBalls) - runRate(b.runs, b.legalBalls));
      const answers = [
        batter
          ? `${nameOf(batter)} has the best strike rate after 10 balls or more: ${strikeRate(batter.runs, batter.balls).toFixed(1)} (${batter.runs} off ${batter.balls}).`
          : "Nobody has faced 10 balls yet.",
        bowler
          ? `${nameOf(bowler)} has the best economy after an over or more: ${runRate(bowler.runs, bowler.legalBalls).toFixed(2)} (${bowler.wickets}/${bowler.runs} in ${formatOvers(bowler.legalBalls)} overs).`
          : "Nobody has bowled a full over yet.",
      ];
      return args.rate ? answers[args.rate === "economy" ? 1 : 0]! : answers.join(" ");
    },
  }),
  batter_stats: define({
    description: "Runs, balls, fours, sixes, strike rate and dismissal of one or more players",
    args: z.object({ player: playerName }),
    run: ({ state }, { player }) =>
      findPlayers(player, state)
        .map(({ id, name }) => {
          const innings = state.innings.find((each) => each.batters.some((card) => card.playerId === id));
          const card = innings?.batters.find((each) => each.playerId === id);
          if (!innings || !card || card.status === "yet_to_bat")
            return `${name} has not batted in this match yet.`;
          const rate = strikeRate(card.runs, card.balls).toFixed(1);
          const fall = innings.fallOfWickets.find((each) => each.playerId === id);
          const end = `${describeDismissal(card)}${fall ? `, at ${fall.runs}/${fall.wicket}` : ""}`;
          return `${name} has ${card.runs} off ${plural(card.balls, "ball")} with ${plural(card.fours, "four")} and ${plural(card.sixes, "six", "sixes")}, strike rate ${rate} (${end}).`;
        })
        .join(" "),
  }),
  bowler_stats: define({
    description: "Overs, maidens, runs, wickets and economy of one or more players",
    args: z.object({ player: playerName }),
    run: ({ state }, { player }) =>
      findPlayers(player, state)
        .map(({ id, name }) => {
          const cards = state.innings.flatMap((innings) => innings.bowlers);
          const card = cards.find((each) => each.playerId === id);
          if (!card) return `${name} has not bowled in this match yet.`;
          return `${name} has ${plural(card.wickets, "wicket")} for ${plural(card.runs, "run")} in ${formatOvers(card.legalBalls)} overs with ${plural(card.maidens, "maiden")}, economy ${runRate(card.runs, card.legalBalls).toFixed(2)}.`;
        })
        .join(" "),
  }),
  count: define({
    description:
      "Counts runs, balls, wickets, fours, sixes, boundaries, singles, dot balls or extras. Gives a total, or with `by` names the batter, bowler, pair of batters, over or area of the ground with the most. Can be limited to a player, one player against another, a team, an innings or some overs. Use it for: who hit the most sixes, the most expensive over, the biggest partnership, where a batter scored, dot balls in the powerplay",
    args: countForm,
    run: countOnBalls,
  }),
  partnership: define({
    description: "Runs and balls of the two batters who are in now",
    args: none,
    run: ({ state }) => {
      if (state.result) return `The match is over: ${state.result.text}.`;
      const innings = currentInnings(state);
      const start = innings.fallOfWickets.at(-1) ?? { runs: 0, legalBalls: 0 };
      const pair = listOf([innings.strikerId, innings.nonStrikerId].map((id) => getPlayer(id).name));
      return `${pair} have put on ${plural(innings.runs - start.runs, "run")} in ${plural(innings.legalBalls - start.legalBalls, "ball")} for wicket ${innings.wickets + 1}.`;
    },
  }),
  wicket: define({
    description: "The last wicket, or wicket number 1 to 10: who got out, how, and at what score",
    args: z.object({ number: z.coerce.number().int().min(1).max(MAX_WICKETS).optional(), ...scope }),
    run: ({ state }, { number, ...args }) => {
      const chosen = inningsOf(state, args).filter((innings) => innings.wickets >= (number ?? 1));
      if (chosen.length === 0) return "That wicket has not fallen in this match yet.";
      // "The last wicket" is one wicket. "The first wicket" can be one in each innings.
      return (number ? chosen : chosen.slice(-1))
        .map((innings) => {
          const fall = innings.fallOfWickets.at(number ? number - 1 : -1)!;
          const card = innings.batters.find((each) => each.playerId === fall.playerId)!;
          return `Wicket ${fall.wicket} for ${teamName(innings)} was ${nameOf(card)}, out for ${card.runs} (${describeDismissal(card)}) at ${fall.runs}/${fall.wicket} after ${formatOvers(fall.legalBalls)} overs.`;
        })
        .join(" ");
    },
  }),
  dismissals: define({
    description: "How many batters, and who, were caught, bowled, lbw, stumped or run out",
    args: z.object(scope),
    run: ({ state }, args) => {
      const out = inningsOf(state, args).flatMap((innings) =>
        innings.batters.filter((card) => card.dismissal),
      );
      const ways = (Object.entries(WAYS_OUT) as [WicketKind, string][]).map(([kind, words]) => {
        const names = out.filter((card) => card.dismissal!.kind === kind).map(shortNameIn);
        return `${names.length} ${words}${names.length > 0 ? ` (${names.join(", ")})` : ""}`;
      });
      return `${plural(out.length, "wicket")}: ${listOf(ways)}.`;
    },
  }),
  milestones: define({
    description: "Hundreds, fifties, ducks, five wickets by one bowler, and maiden overs",
    args: none,
    run: ({ state }) => {
      const batters = state.innings.flatMap((innings) => innings.batters);
      const bowlers = state.innings.flatMap((innings) => innings.bowlers);
      const names = (cards: Card[]) => listOf(cards.map(nameOf)) || "none";
      return [
        `Hundreds: ${names(batters.filter((card) => card.runs >= 100))}.`,
        `Fifties: ${names(batters.filter((card) => card.runs >= 50 && card.runs < 100))}.`,
        `Ducks: ${names(batters.filter((card) => card.status === "out" && card.runs === 0))}.`,
        `Five wickets: ${names(bowlers.filter((card) => card.wickets >= 5))}.`,
        `Maiden overs: ${names(bowlers.filter((card) => card.maidens > 0))}.`,
      ].join(" ");
    },
  }),
  extras: define({
    description: "Extras: wides, no-balls, byes and leg-byes",
    args: none,
    run: ({ state }) =>
      // Always both sides, because "their extras" can mean those they bowled or those they were given.
      perInnings(state, {}, (innings) => {
        const { wides, noBalls, byes, legByes } = innings.extras;
        return `${teamName(innings)} have received ${plural(totalExtras(innings), "extra")} from ${getTeam(innings.bowlingTeamId).name} (${plural(wides, "wide")}, ${plural(noBalls, "no-ball")}, ${plural(byes, "bye")}, ${plural(legByes, "leg-bye")}).`;
      }),
  }),
  boundaries: define({
    description: "Number of fours and sixes hit by each team",
    args: z.object(scope),
    run: ({ state }, args) =>
      perInnings(state, args, (innings) => {
        const count = (key: "fours" | "sixes") => innings.batters.reduce((sum, card) => sum + card[key], 0);
        return `${teamName(innings)} have hit ${plural(count("fours"), "four")} and ${plural(count("sixes"), "six", "sixes")}.`;
      }),
  }),
  boundary: define({
    description: "Who hit the last four, six or boundary, or the first one, and where",
    args: z.object({
      what: z.enum(["fours", "sixes", "boundaries"]).default("boundaries"),
      first: z.boolean().default(false),
    }),
    run: async (context, { what, first }) => {
      const wanted = { fours: [4], sixes: [6], boundaries: [4, 6] }[what];
      const name = { fours: "four", sixes: "six", boundaries: "boundary" }[what];
      const hits = (await ballsOf(context)).filter((ball) => wanted.includes(ball.boundary ?? 0));
      const hit = hits.at(first ? 0 : -1);
      if (!hit) return `Nobody has hit a ${name} yet.`;
      const where = hit.shot?.zone ? ` towards ${hit.shot.zone}` : "";
      return `${hit.batter} hit the ${first ? "first" : "last"} ${name}${where} against ${hit.bowler}, on ball ${hit.ballNumber} of innings ${hit.innings}.`;
    },
  }),
  last_balls: define({
    description: "What happened on the last N balls (count 1 to 12)",
    args: z.object({ count: z.coerce.number().int().min(1).max(12).default(6) }),
    run: async (context, { count }) => {
      const recent = (await ballsOf(context)).slice(-count);
      if (recent.length === 0) return "No ball has been bowled yet.";
      if (recent.length === 1) return describeBall(recent[0]!);
      return `The last ${recent.length} balls: ${inShort(recent)}.`;
    },
  }),
  one_ball: define({
    description: "What happened on one ball. Ball 3.4 is over 4, ball 4",
    args: z.object({ over: overNumber, ball: z.coerce.number().int().min(1).max(BALLS_PER_OVER), ...scope }),
    run: async (context, { over, ball, ...args }) => {
      const wanted = inningsOf(context.state, args).map((innings) => innings.number);
      const found = (await ballsOf(context)).filter(
        (each) => each.over === over && each.ballInOver === ball && wanted.includes(each.innings),
      );
      return found.map(describeBall).join(" ") || NOT_YET;
    },
  }),
  over_summary: define({
    description: "Runs and wickets in one over (1 to 20), in this innings unless another one is named",
    args: z.object({ over: overNumber, ...scope }),
    run: async (context, { over, ...args }) => {
      const { state } = context;
      const chosen = args.innings || args.team ? inningsOf(state, args).at(0) : currentInnings(state);
      const rows = (await ballsOf(context)).filter(
        (ball) => ball.innings === chosen?.number && ball.over === over,
      );
      if (rows.length === 0) return NOT_YET;
      return `Over ${over} of innings ${chosen!.number}, bowled by ${rows[0]!.bowler}: ${inShort(rows)}.`;
    },
  }),
  innings_comparison: define({
    description: "Which side is ahead now: how the two innings compare at the same stage",
    args: none,
    run: async (context) => {
      const [first, second] = context.state.innings;
      if (!second) return `Only the first innings has been played so far: ${scoreLine(first!)}.`;
      if (second.legalBalls === 0) {
        return `${scoreLine(first!)}. ${teamName(second)} have not faced a legal ball yet.`;
      }
      // The first innings after the same number of legal balls.
      const stage = Math.min(second.legalBalls, first!.legalBalls);
      const then = (await ballsOf(context)).findLast(
        (ball) => ball.innings === 1 && ball.score.legalBalls === stage,
      )!.score;
      return `${scoreLine(second)}. At the same stage ${teamName(first!)} were ${then.runs}/${then.wickets}, and they finished on ${first!.runs}/${first!.wickets}.`;
    },
  }),
  about_match: define({
    description:
      "Which match this is: the event, the date and the place, and whether it is real or simulated",
    args: none,
    run: ({ state }) => {
      const { title, record } = infoOf(state);
      return record
        ? `This is ${title}: ${describeRecord(record)}. It was really played then, and is played again here ball by ball.`
        : `This is ${title}. The players are real, but the match is simulated: none of these balls were bowled on a real ground. It is always live.`;
    },
  }),
  teams: define({
    description: "Which teams are playing, who batted first, and the openers with their scores",
    args: none,
    run: ({ state }) => {
      const openers = state.innings.map(
        (innings) => `${listOf(innings.batters.slice(0, 2).map(withScore))} opened for ${teamName(innings)}.`,
      );
      return `${listOf(teamsOf(state).map((team) => team.name))} are playing. ${teamName(state.innings[0]!)} batted first. ${openers.join(" ")}`;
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
  if (!parsed.success || !namesOnlyThisMatch(parsed.data, match.state)) return null;
  return { answer: await definition.run({ db, match, state: match.state }, parsed.data), source };
}

/** A model may come up with a player or a team who is not in this match. */
function namesOnlyThisMatch(args: unknown, state: MatchState): boolean {
  const { player, against, team } = args as { player?: string; against?: string; team?: string };
  const areHere = [player, against].every((name) => !name || isPlayerHere(name, state));
  return areHere && (!team || findTeam(team, state) !== null);
}

// ---------------------------------------------------------------------------
// Parts of sentences
// ---------------------------------------------------------------------------

type Card = { playerId: string };
const nameOf = (card: Card) => getPlayer(card.playerId).name;
const shortNameIn = (card: Card) => getPlayer(card.playerId).shortName;
const withScore = (card: InningsState["batters"][number]) =>
  `${nameOf(card)} (${card.runs} off ${card.balls})`;
const teamName = (innings: InningsState) => getTeam(innings.battingTeamId).name;
const scoreLine = (innings: InningsState) =>
  `${teamName(innings)} ${innings.runs}/${innings.wickets} in ${formatOvers(innings.legalBalls)} overs`;
const ballsOf = ({ db, match }: Context) => getRoundBalls(db, match.id, match.round);
const WAYS_OUT: Record<WicketKind, string> = {
  caught: "caught",
  bowled: "bowled",
  lbw: "lbw",
  stumped: "stumped",
  runout: "run out",
};

/** One sentence for each innings that the question is about. */
function perInnings(state: MatchState, args: Scope, write: (innings: InningsState) => string): string {
  return inningsOf(state, args).map(write).join(" ") || NOT_YET;
}

function liveLine(state: MatchState, innings: InningsState): string {
  const [striker, other] = [innings.strikerId, innings.nonStrikerId].map((id) =>
    innings.batters.find((card) => card.playerId === id)!,
  );
  const over = innings.overs.at(-1);
  const bowler = over && getPlayer(over.bowlerId).name;
  return [
    `${scoreLine(innings)}.`,
    `${withScore(striker!)} and ${withScore(other!)} are batting, with ${shortNameIn(striker!)} on strike.`,
    bowler && (over.complete ? `${bowler} bowled the last over.` : `${bowler} is bowling.`),
    state.target && `They are chasing ${state.target}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

const labelOf = (ball: BallMessage) => (ball.label === "." ? "0" : ball.label);

/** "1, 0, 4, W. That is 5 runs and 1 wicket" */
function inShort(balls: BallMessage[]): string {
  const runs = balls.reduce((total, ball) => total + ball.runs, 0);
  const wickets = balls.filter((ball) => ball.wicket).length;
  return `${balls.map(labelOf).join(", ")}. That is ${plural(runs, "run")} and ${plural(wickets, "wicket")}`;
}

function describeBall(ball: BallMessage): string {
  const place = `Ball ${ball.ballNumber} of innings ${ball.innings}, ${ball.bowler} to ${ball.batter}`;
  return `${place}: ${labelOf(ball)}. ${ball.commentary ?? ""}`.trim();
}
