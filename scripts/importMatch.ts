/**
 * Turns one match from Cricsheet into the short record that the server plays again.
 *
 *   npx tsx scripts/importMatch.ts 1415755.json ind-sa-2024
 *
 * The teams must be in `realMatches.ts` first. The script stops at anything that our engine cannot play in
 * the same way, and at the end it plays the record and compares the result with the original.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { format, resolveConfig } from "prettier";
import {
  applyBall,
  findMatch,
  getPlayer,
  matchOfTeam,
  type MatchState,
  type Team,
  type WicketKind,
} from "../packages/shared/src";
import {
  firstState,
  nextRecordedBall,
  type RecordedOver,
  type Recording,
} from "../apps/server/src/services/recordings";

interface SheetBall {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: { batter: number; extras: number; total: number; non_boundary?: boolean };
  extras?: Partial<Record<"wides" | "noballs" | "byes" | "legbyes" | "penalty", number>>;
  wickets?: { player_out: string; kind: string; fielders?: { name?: string; substitute?: boolean }[] }[];
}
interface Sheet {
  info: { teams: string[]; outcome: { winner?: string; by?: { runs?: number; wickets?: number } } };
  innings: { team: string; overs: { over: number; deliveries: SheetBall[] }[]; super_over?: boolean }[];
}

function need(condition: unknown, problem: string): asserts condition {
  if (!condition) throw new Error(problem);
}

const [file, matchId] = process.argv.slice(2);
const match = findMatch(matchId ?? "");
need(
  file && match?.record,
  "Usage: npx tsx scripts/importMatch.ts <file from Cricsheet> <id of a real match>",
);
const sheet = JSON.parse(readFileSync(file, "utf8")) as Sheet;

/** Two players whom Cricsheet lists under initials that do not fit the name everybody uses. */
const OTHER_NAMES: Record<string, string> = {
  "CV Varun": "Varun Chakaravarthy",
  "KD Karthik": "Dinesh Karthik",
};

/** Cricsheet writes "RG Sharma". That is the player with the same surname and the same first letter. */
function shortNameIn(team: Team, nameInFile: string): string {
  const name = OTHER_NAMES[nameInFile] ?? nameInFile;
  const key = (full: string) => `${full[0]} ${full.split(" ").at(-1)}`;
  const same = team.players.filter((player) => player.name === name);
  const alike = team.players.filter((player) => key(player.name) === key(name));
  const [player, another] = same.length > 0 ? same : alike;
  need(player && !another, `${nameInFile} is not exactly one player of ${team.name}`);
  return player.shortName;
}

const KINDS: Record<string, WicketKind> = {
  bowled: "bowled",
  caught: "caught",
  "caught and bowled": "caught",
  lbw: "lbw",
  stumped: "stumped",
  "run out": "runout",
};
const SUFFIXES = { wides: "wd", noballs: "nb", byes: "b", legbyes: "lb", penalty: "?" };

function readOver(deliveries: SheetBall[], batting: Team, bowling: Team): RecordedOver {
  const { bowler } = deliveries[0]!;
  const out: NonNullable<RecordedOver["out"]> = [];
  const balls = deliveries.map((ball) => {
    const extras = Object.keys(ball.extras ?? {}) as (keyof typeof SUFFIXES)[];
    const { batter: batRuns, total, non_boundary: wasRun } = ball.runs;
    need(ball.bowler === bowler, "The bowler changed during an over");
    need(extras.length <= 1 && !ball.extras?.penalty, "Two kinds of extras on one ball");
    need(!extras[0] || batRuns === 0 || extras[0] === "noballs", "Runs off the bat together with extras");
    need(extras[0] !== "noballs" || ball.extras!.noballs === 1, "Byes on a no-ball");
    need(!wasRun && batRuns !== 5, "Four, five or six that did not come from a boundary");
    need((ball.wickets?.length ?? 0) <= 1, "Two wickets on one ball");
    const [wicket] = ball.wickets ?? [];
    if (wicket) {
      const how = KINDS[wicket.kind];
      need(how, `The engine does not know "${wicket.kind}"`);
      const [fielder] = wicket.fielders ?? [];
      const catcher =
        wicket.kind === "caught and bowled" ? bowler : fielder?.substitute ? null : fielder?.name;
      const by = catcher && shortNameIn(bowling, catcher);
      out.push({ who: shortNameIn(batting, wicket.player_out), how, ...(by ? { by } : {}) });
    }
    const label = extras[0] ? `${total}${SUFFIXES[extras[0]]}` : total === 0 ? "." : String(total);
    return wicket ? `${label === "." ? "" : label}W` : label;
  });
  return { bowler: shortNameIn(bowling, bowler), balls: balls.join(" "), ...(out.length > 0 ? { out } : {}) };
}

need(sheet.innings.length === 2, "The match needs exactly two innings");
const recording: Recording = {
  innings: sheet.innings.map(({ team: name, overs }) => {
    const batting = match.teams.find((team) => team.name === name);
    need(batting, `${name} is not in this match`);
    const bowling = match.teams.find((team) => team !== batting)!;
    return { team: name, overs: overs.map(({ deliveries }) => readOver(deliveries, batting, bowling)) };
  }),
};

// Play it, and compare every ball with the original.
let state: MatchState = firstState(recording, match.teams);
for (const { overs } of sheet.innings) {
  for (const { over, deliveries } of overs) {
    for (const original of deliveries) {
      const ball = nextRecordedBall(recording, state);
      const where = `Innings ${ball.innings}, ball ${ball.over - 1}.${ball.ballInOver}`;
      const batting = matchOfTeam(state.innings[0]!.battingTeamId).teams.find((team) =>
        team.players.some((player) => player.id === ball.strikerId),
      )!;
      need(ball.over === over + 1, `${where}: the original is in over ${over + 1}`);
      need(
        getPlayer(ball.strikerId).shortName === shortNameIn(batting, original.batter) &&
          getPlayer(ball.nonStrikerId).shortName === shortNameIn(batting, original.non_striker),
        `${where}: in the original, ${original.batter} was on strike`,
      );
      need(ball.batRuns + ball.extraRuns === original.runs.total, `${where}: the runs are different`);
      state = applyBall(state, ball);
    }
  }
}
const { winner, by } = sheet.info.outcome;
const margin = by?.runs ? `${by.runs} run` : `${by?.wickets} wicket`;
need(state.result?.text.startsWith(`${winner} won by ${margin}`), `Our result is "${state.result?.text}"`);

const target = `apps/server/src/data/${matchId}.json`;
const style = { ...(await resolveConfig(target)), parser: "json" };
writeFileSync(target, await format(JSON.stringify(recording), style));
const scores = state.innings.map((innings) => `${innings.runs}/${innings.wickets}`).join(" and ");
console.log(`${target}: ${scores}. ${state.result!.text}.`);
