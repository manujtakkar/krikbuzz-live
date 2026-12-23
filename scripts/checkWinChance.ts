/**
 * How good is the win chance in real matches? Unpack the men's T20 internationals from Cricsheet (JSON) first.
 *
 *   npx tsx scripts/checkWinChance.ts <folder>
 *
 * It asks for the chance after each over of every match between two full members of the ICC. The matches before
 * 2020 give the two numbers in `realWinChance()`. The matches since then are the test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { realWinChance, winChance, type MatchState } from "../packages/shared/src";

interface Sheet {
  info: {
    dates: string[];
    teams: string[];
    overs?: number;
    outcome: { winner?: string; result?: string; method?: string };
  };
  innings?: { team: string; overs: { deliveries: SheetBall[] }[] }[];
}
interface SheetBall {
  runs: { total: number };
  extras?: { wides?: number; noballs?: number };
  wickets?: { kind: string }[];
}
/** What we said after an over, and what came true: 1 when the side batting first won, 0.5 for a tie. */
interface Moment {
  match: string;
  isOld: boolean;
  chased: number;
  raw: number;
  real: number;
  won: number;
}

const FULL_MEMBERS =
  "Afghanistan, Australia, Bangladesh, England, India, Ireland, New Zealand, Pakistan, South Africa, Sri Lanka, West Indies, Zimbabwe";

function momentsOf(match: string, { info, innings }: Sheet): Moment[] {
  const { winner, result, method } = info.outcome;
  const isTie = result === "tie";
  const isFull = info.overs === 20 && !method && (winner || isTie) && innings && innings.length >= 2;
  if (!isFull || !info.teams.every((team) => FULL_MEMBERS.split(", ").includes(team))) return [];

  const moments: Moment[] = [];
  const played: { runs: number; wickets: number; legalBalls: number; battingTeamId: string }[] = [];
  for (const { team, overs } of innings.slice(0, 2)) {
    const now = { runs: 0, wickets: 0, legalBalls: 0, battingTeamId: team };
    played.push(now);
    for (const ball of overs.flatMap((over) => over.deliveries)) {
      now.runs += ball.runs.total;
      now.wickets += (ball.wickets ?? []).filter(({ kind }) => !kind.startsWith("retired")).length;
      if (ball.extras?.wides || ball.extras?.noballs) continue;
      now.legalBalls++;
      const isWon = played.length === 2 && now.runs > played[0]!.runs;
      if (now.legalBalls % 6 !== 0 || now.legalBalls >= 120 || now.wickets >= 10 || isWon) continue;
      // The estimate reads nothing else of the state.
      const state = { innings: played, currentInnings: played.length, result: null } as unknown as MatchState;
      moments.push({
        match,
        isOld: info.dates[0]! < "2020",
        chased: played.length === 2 ? now.legalBalls / 120 : 0,
        raw: winChance(state),
        real: realWinChance(state),
        won: isTie ? 0.5 : Number(winner === innings[0]!.team),
      });
    }
  }
  return moments;
}

/** The two weights that fit best, for the start and the end of the chase (logistic regression, Newton's method). */
function fitWeights(moments: Moment[]): [number, number] {
  let [atStart, growth] = [1, 0];
  for (let round = 0; round < 50; round++) {
    let [slopeA, slopeB, curveAA, curveAB, curveBB] = [0, 0, 0, 0, 0];
    for (const { raw, chased, won } of moments) {
      const chance = Math.min(1 - 1e-6, Math.max(1e-6, raw));
      const a = Math.log(chance / (1 - chance));
      const b = a * chased;
      const said = 1 / (1 + Math.exp(-(atStart * a + growth * b)));
      const spread = said * (1 - said);
      slopeA += (said - won) * a;
      slopeB += (said - won) * b;
      curveAA += spread * a * a;
      curveAB += spread * a * b;
      curveBB += spread * b * b;
    }
    const scale = curveAA * curveBB - curveAB * curveAB;
    atStart -= (curveBB * slopeA - curveAB * slopeB) / scale;
    growth -= (curveAA * slopeB - curveAB * slopeA) / scale;
  }
  return [atStart, atStart + growth];
}

/** For ten bands, from "0 to 10 percent" up: how many came true, and how far that is from what we said. */
function compare(moments: Moment[], pick: (moment: Moment) => number) {
  const bands = Array.from({ length: 10 }, (_, band) =>
    moments.filter((each) => Math.min(9, Math.floor(pick(each) * 10)) === band),
  );
  const sum = (list: Moment[], value: (moment: Moment) => number) =>
    list.reduce((total, each) => total + value(each), 0);
  return {
    cameTrue: bands.map((list) => `${Math.round((100 * sum(list, (each) => each.won)) / list.length)}%`),
    gap: (
      (100 * bands.reduce((total, list) => total + Math.abs(sum(list, (each) => pick(each) - each.won)), 0)) /
      moments.length
    ).toFixed(1),
  };
}

const folder = process.argv[2];
if (!folder) throw new Error("Usage: npx tsx scripts/checkWinChance.ts <folder with files from Cricsheet>");
const all = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .flatMap((name) => momentsOf(name, JSON.parse(readFileSync(join(folder, name), "utf8")) as Sheet));
const old = all.filter((each) => each.isOld);
const recent = all.filter((each) => !each.isOld);
const matches = (list: Moment[]) => new Set(list.map((each) => each.match)).size;

const [start, end] = fitWeights(old).map((weight) => weight.toFixed(2));
console.log(
  `${matches(old)} matches before 2020. Best weights: ${start} before the chase, ${end} at its end.`,
);
const before = compare(recent, (each) => each.raw);
const after = compare(recent, (each) => each.real);
console.log(`${matches(recent)} matches since 2020. How often it came true:`);
console.table(
  before.cameTrue.map((_, band) => ({
    "we said": `${band * 10} to ${band * 10 + 10}%`,
    winChance: before.cameTrue[band],
    realWinChance: after.cameTrue[band],
  })),
);
console.log(`Average distance: ${before.gap} points before, ${after.gap} after.`);
