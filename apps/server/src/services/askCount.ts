import { z } from "zod";
import { getTeam, otherTeam, type BallMessage } from "@krikbuzz/shared";
import {
  findPlayers,
  findTeam,
  infoOf,
  listOf,
  NOT_YET,
  overNumber,
  playerName,
  plural,
  scope,
  type Context,
} from "./askWords";
import { getRoundBalls } from "./matches";

/** What can be counted: one, many, what the batting side did, what the bowling side did. */
const THINGS = {
  runs: ["run", "runs", "made", "conceded"],
  balls: ["ball", "balls", "faced", "bowled"],
  wickets: ["wicket", "wickets", "lost", "taken"],
  fours: ["four", "fours", "hit", "conceded"],
  sixes: ["six", "sixes", "hit", "conceded"],
  boundaries: ["boundary", "boundaries", "hit", "conceded"],
  singles: ["single", "singles", "run", "conceded"],
  dots: ["dot ball", "dot balls", "played", "bowled"],
  extras: ["extra", "extras", "received", "given away"],
} as const;
type Thing = keyof typeof THINGS;
/** Byes and leg-byes are extras too, but they do not count against the bowler. */
const BOWLERS_EXTRAS = [
  "run in wides and no-balls",
  "runs in wides and no-balls",
  "received",
  "given away",
] as const;

/**
 * A form for questions about numbers: count one thing, on the balls that fit. The router or the model
 * fills it in. Neither ever sees the result, and code writes the sentence.
 */
export const countForm = z.object({
  what: z.enum(Object.keys(THINGS) as [Thing, ...Thing[]]).default("runs"),
  /** Compare these, and name the one with the most. Without it, the answer is a total. */
  by: z.enum(["batter", "bowler", "pair", "over", "area"]).optional(),
  /** Name the one with the fewest instead. */
  least: z.boolean().default(false),
  player: playerName.optional(),
  role: z.enum(["batter", "bowler"]).default("batter"),
  /** Only the balls between `player` and this one: "How many runs did Zaveri score off Sardeshi?" */
  against: playerName.optional(),
  from: overNumber.default(1),
  to: overNumber.default(20),
  ...scope,
});

export async function countOnBalls(
  { db, match, state }: Context,
  { what, by, least, role, from, to, ...form }: z.output<typeof countForm>,
): Promise<string> {
  if (by === "area" && infoOf(state).record)
    return "The record of this match does not say where the balls went.";
  const who = form.player ? findPlayers(form.player, state)[0]! : null;
  const opponent = form.against ? findPlayers(form.against, state)[0]! : null;
  const teamId = form.team && findTeam(form.team, state)?.id;
  const isBowling = by === "bowler" || (role === "bowler" && by !== "batter");
  const teamOf = (ball: BallMessage) =>
    isBowling ? otherTeam(ball.battingTeamId) : getTeam(ball.battingTeamId);

  const when = `${opponent ? ` against ${opponent.name}` : ""}${whenText(from, to, form.innings)}`;

  const played = (await getRoundBalls(db, match.id, match.round, form.innings)).filter(
    (ball) =>
      ball.over >= from &&
      ball.over <= to &&
      (!teamId || teamOf(ball).id === teamId) &&
      // An over that is still going on could not be called the cheapest one.
      !(least && by === "over" && !state.innings[ball.innings - 1]?.overs[ball.over - 1]?.complete),
  );
  if (played.length === 0) return NOT_YET;
  const balls = played.filter((ball) => {
    const [one, other] =
      role === "bowler" ? [ball.bowlerId, ball.strikerId] : [ball.strikerId, ball.bowlerId];
    return (!who || one === who.id) && (!opponent || other === opponent.id);
  });
  if (balls.length === 0) {
    return `${(who ?? opponent)!.name} did not ${role === "bowler" ? "bowl" : "bat"}${who ? when : ""}.`;
  }

  /** Whose number this is: runs off the bat for a batter, runs charged to a bowler, or all runs. */
  const side =
    by === "area" ? "batter" : by === "over" || by === "pair" ? "team" : (by ?? (who ? role : "team"));
  const totals = new Map<string, number>();
  for (const ball of balls) {
    const key = {
      batter: ball.batter,
      bowler: ball.bowler,
      // Two batters are in together only once in an innings, so their names are enough.
      pair: [ball.batter, ball.nonStriker].sort().join(" and "),
      over: `over ${ball.over} of innings ${ball.innings}`,
      area: ball.shot?.zone,
      total: who?.name ?? teamOf(ball).name,
    }[by ?? "total"];
    if (key) totals.set(key, (totals.get(key) ?? 0) + worth(ball, what, side));
  }

  const [one, many, batted, bowled] = what === "extras" && side === "bowler" ? BOWLERS_EXTRAS : THINGS[what];
  const did = isBowling ? bowled : batted;
  if (!by) {
    return [...totals]
      .map(([name, count]) => `${name} ${who ? "has" : "have"} ${did} ${plural(count, one, many)}${when}.`)
      .join(" ");
  }

  const ranked = [...totals].sort((a, b) => (least ? a[1] - b[1] : b[1] - a[1]));
  const best = ranked[0]?.[1] ?? 0;
  if (best === 0 && !least) return `There are no ${many}${when} yet.`;
  const leaders = ranked.filter(([, count]) => count === best).map(([name]) => name);
  const others = ranked.filter(([, count]) => count !== best && count > 0).slice(0, by === "area" ? 7 : 2);
  const next = others.map(([name, count]) => `${name} (${count})`);
  const most = `${least ? "fewest" : "most"} ${many}${by === "pair" ? " together" : ""}${who ? ` ${role === "bowler" ? "off" : "by"} ${who.name}` : ""}${when}`;
  const count = `${best}${leaders.length > 1 ? " each" : ""}.${next.length > 0 ? ` Next: ${next.join(", ")}.` : ""}`;
  if (by === "over") return `The ${most} came in ${listOf(leaders)}: ${count}`;
  if (by === "area") return `The ${most} came towards ${listOf(leaders)}: ${count}`;
  return `${listOf(leaders)} ${leaders.length > 1 || by === "pair" ? "have" : "has"} ${did} the ${most}: ${count}`;
}

/** What one ball adds to the count. The same rules as in the engine. */
function worth(ball: BallMessage, what: Thing, side: "batter" | "bowler" | "team"): number {
  // A bowler pays for wides and no-balls, but not for byes and leg-byes.
  const isBowlersFault = ball.extraType === "wide" || ball.extraType === "noball";
  const charged = isBowlersFault ? ball.extraRuns : 0;
  switch (what) {
    case "runs":
      return side === "batter" ? ball.batRuns : side === "bowler" ? ball.batRuns + charged : ball.runs;
    case "balls":
      // A wide does not count for the batter. For the bowler, a no-ball does not count either.
      return ball.extraType === "wide" || (side !== "batter" && isBowlersFault) ? 0 : 1;
    case "wickets":
      return ball.wicket && !(side === "bowler" && ball.wicket.kind === "runout") ? 1 : 0;
    case "extras":
      return side === "bowler" ? charged : ball.extraRuns;
    case "dots":
      return ball.runs === 0 ? 1 : 0;
    case "singles":
      return ball.batRuns === 1 ? 1 : 0;
    case "fours":
      return ball.boundary === 4 ? 1 : 0;
    case "sixes":
      return ball.boundary === 6 ? 1 : 0;
    case "boundaries":
      return ball.boundary ? 1 : 0;
  }
}

/** " in overs 1 to 6 of innings 1", or nothing when the whole match counts. */
function whenText(from: number, to: number, innings?: number): string {
  const overs = from === to ? `over ${from}` : from > 1 || to < 20 ? `overs ${from} to ${to}` : "";
  const parts = [overs, innings ? `innings ${innings}` : ""].filter(Boolean);
  return parts.length > 0 ? ` in ${parts.join(" of ")}` : "";
}
