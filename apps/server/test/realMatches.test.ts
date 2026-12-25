import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyBall,
  findMatch,
  formatOvers,
  getPlayer,
  MATCHES,
  suggestQuestions,
  type InningsState,
  type MatchState,
} from "@krikbuzz/shared";
import { ENGLISH } from "../src/ai/english";
import { HINDI } from "../src/ai/hindi";
import { hindiName } from "../src/ai/hindiWords";
import { routeByKeyword } from "../src/services/askRouter";
import { sourceOf } from "../src/services/ballSources";
import { roundFacts } from "../src/services/commentary";
import { getBallsAfter, getMatch } from "../src/services/matches";
import { readLabel } from "../src/services/recordings";
import { adminToken, newFan, range, request, startTestApp, waitFor, type TestApp } from "./helpers";
import { TestSocket } from "./wsClient";

const REAL = MATCHES.filter((match) => match.record);

/** The state after every ball of a real match, the last one at the end. */
function playAll(matchId: string): MatchState[] {
  const source = sourceOf(matchId);
  const states = [source.firstState(1)];
  while (states.at(-1)!.status === "live") {
    const state = states.at(-1)!;
    states.push(applyBall(state, source.nextBall(state, 1)));
  }
  return states;
}

const shortNameOfId = (id: string) => getPlayer(id).shortName;
const batting = (innings: InningsState) =>
  innings.batters
    .filter((card) => card.status !== "yet_to_bat")
    .map(
      (card) =>
        `${shortNameOfId(card.playerId)} ${card.runs}${card.status === "out" ? "" : "*"}(${card.balls})`,
    )
    .join(", ");
const bowling = (innings: InningsState) =>
  innings.bowlers.map((card) => `${shortNameOfId(card.playerId)} ${card.wickets}/${card.runs}`).join(", ");

/** The published scorecards. An asterisk means not out. Bowlers are in the order in which they came on. */
const SCORECARDS: Record<
  string,
  { result: string; innings: [score: string, batting: string, bowling: string][] }
> = {
  "ind-sa-2024": {
    result: "India won by 7 runs",
    innings: [
      [
        "176/7 (20.0)",
        "Rohit 9(5), Kohli 76(59), Pant 0(2), Suryakumar 3(4), Axar 47(31), Dube 27(16), Hardik 5*(2), Jadeja 2(2)",
        "Jansen 1/49, Maharaj 2/23, Rabada 1/36, Markram 0/16, Nortje 2/26, Shamsi 0/26",
      ],
      [
        "169/8 (20.0)",
        "Hendricks 4(5), de Kock 39(31), Markram 4(5), Stubbs 31(21), Klaasen 52(27), Miller 21(17), Jansen 2(4), Maharaj 2*(7), Rabada 4(3), Nortje 1*(1)",
        "Arshdeep 2/20, Bumrah 2/18, Axar 1/49, Kuldeep 0/45, Hardik 3/20, Jadeja 0/12",
      ],
    ],
  },
  "ind-pak-2022": {
    result: "India won by 4 wickets",
    innings: [
      [
        "159/8 (20.0)",
        "Rizwan 4(12), Babar 0(1), Masood 52*(42), Iftikhar 51(34), Shadab 5(6), Haider 2(4), Nawaz 9(6), Asif 2(3), Shaheen 16(8), Rauf 6*(4)",
        "Bhuvneshwar 1/22, Arshdeep 3/32, Shami 1/25, Hardik 3/30, Ashwin 0/23, Axar 0/21",
      ],
      [
        "160/6 (20.0)",
        "Rahul 4(8), Rohit 4(7), Kohli 82*(53), Suryakumar 15(10), Axar 2(3), Hardik 40(37), Karthik 1(2), Ashwin 1*(1)",
        "Shaheen 0/34, Naseem 1/23, Rauf 2/36, Shadab 0/21, Nawaz 2/42",
      ],
    ],
  },
  "ind-nz-2026": {
    result: "India won by 96 runs",
    innings: [
      [
        "255/5 (20.0)",
        "Samson 89(46), Abhishek 52(21), Kishan 54(25), Hardik 18(13), Suryakumar 0(1), Tilak 8*(6), Dube 26*(8)",
        "Henry 1/49, Phillips 0/5, Duffy 0/42, Ferguson 0/48, Santner 0/33, Ravindra 1/32, Neesham 3/46",
      ],
      [
        "159/10 (19.0)",
        "Seifert 52(26), Allen 9(7), Ravindra 1(2), Phillips 5(5), Chapman 3(8), Mitchell 17(11), Santner 43(35), Neesham 8(7), Henry 0(1), Ferguson 6*(7), Duffy 3(5)",
        "Arshdeep 0/32, Hardik 1/36, Axar 3/27, Bumrah 4/15, Varun 1/39, Abhishek 1/5",
      ],
    ],
  },
};

describe.each(REAL)("$id", ({ id }) => {
  it("ends with the published scorecard", () => {
    const { innings, result } = playAll(id).at(-1)!;
    const expected = SCORECARDS[id]!;
    expect(result?.text).toBe(expected.result);
    expect(
      innings.map((each) => [
        `${each.runs}/${each.wickets} (${formatOvers(each.legalBalls)})`,
        batting(each),
        bowling(each),
      ]),
    ).toEqual(expected.innings);
  });

  it("answers every suggested question at every stage by code, without the model", () => {
    for (const state of playAll(id)) {
      for (const question of suggestQuestions(state)) {
        expect(routeByKeyword(question, state), question).toMatchObject({ name: expect.any(String) });
      }
    }
  });
});

describe("names", () => {
  it("are short and different for each player of a match", () => {
    for (const { teams } of MATCHES) {
      const names = teams.flatMap((team) => team.players.map((player) => player.shortName));
      expect(names).toHaveLength(22);
      expect(new Set(names).size).toBe(22);
    }
  });

  it("are the same for a player who is in several matches", () => {
    const names = new Map<string, string>();
    for (const { name, shortName } of MATCHES.flatMap(({ teams }) => teams.flatMap((team) => team.players))) {
      expect(names.get(name) ?? shortName).toBe(shortName);
      names.set(name, shortName);
    }
    expect(names.get("Virat Kohli")).toBe("Kohli");
  });

  it("all have a Hindi form", () => {
    const players = MATCHES.flatMap(({ teams }) => teams.flatMap((team) => team.players));
    for (const { name } of players) expect(hindiName(name)).not.toMatch(/[A-Za-z]/);
  });

  it("start with a capital letter at the start of a sentence", () => {
    const facts = [...roundFacts("en", { source: sourceOf("ind-sa-2024"), number: 1 }).values()].filter(
      ({ batter }) => batter === "Quinton de Kock",
    );
    const lines = facts.flatMap((each) => range(0, 7).map((variant) => ENGLISH.template(each, variant)));
    expect(lines.some((line) => line.startsWith("De Kock"))).toBe(true);
    expect(lines.some((line) => line.includes(" de Kock"))).toBe(true);
    for (const line of lines) expect(line).not.toMatch(/(^|[.!?] )[a-z]/);
  });
});

it.each([
  [".", { batRuns: 0, boundary: null, extraType: null, extraRuns: 0 }],
  ["W", { batRuns: 0, boundary: null, extraType: null, extraRuns: 0 }],
  ["3", { batRuns: 3, boundary: null, extraType: null, extraRuns: 0 }],
  ["6", { batRuns: 6, boundary: 6, extraType: null, extraRuns: 0 }],
  ["1W", { batRuns: 1, boundary: null, extraType: null, extraRuns: 0 }],
  ["1nb", { batRuns: 0, boundary: null, extraType: "noball", extraRuns: 1 }],
  ["7nb", { batRuns: 6, boundary: 6, extraType: "noball", extraRuns: 1 }],
  ["1wdW", { batRuns: 0, boundary: null, extraType: "wide", extraRuns: 1 }],
  ["5wd", { batRuns: 0, boundary: null, extraType: "wide", extraRuns: 5 }],
  ["3b", { batRuns: 0, boundary: null, extraType: "bye", extraRuns: 3 }],
  ["4lb", { batRuns: 0, boundary: null, extraType: "legbye", extraRuns: 4 }],
])("reads the label %s", (label, expected) => {
  expect(readLabel(label)).toEqual(expected);
});

describe("on the server", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startTestApp({ hub: { scoresMs: 50 } });
  });
  afterAll(() => app.close());

  async function ask(question: string, matchId: string) {
    const { token } = await newFan(app);
    return (await request(app, "POST", `/api/matches/${matchId}/ask`, { token, body: { question } })).body;
  }

  it("lists the demo first, and says when and where the real ones were played", async () => {
    const { matches } = (await request(app, "GET", "/api/matches")).body;
    expect(matches.map((match: { id: string }) => match.id)).toEqual(MATCHES.map(({ id }) => id));
    expect(matches[0]).toMatchObject({ id: "demo", status: "live", record: null });
    expect(matches[1]).toMatchObject({
      status: "live",
      title: "India v South Africa",
      record: { event: "T20 World Cup final", date: "2024-06-29", place: "Bridgetown" },
    });
  });

  it("tells every fan the scores of all matches, on arrival and when they change", async () => {
    const fans = await Promise.all([TestSocket.open(app, "demo"), TestSocket.open(app, "ind-nz-2026")]);
    const newest = (fan: TestSocket) => fan.ofType("scores").at(-1)?.matches;
    await waitFor(() => fans.every((fan) => newest(fan)));
    for (const fan of fans) expect(newest(fan)!.map(({ id }) => id)).toEqual(MATCHES.map(({ id }) => id));

    const { score } = await app.bowlBall("demo", { outcome: "6" });
    const expected = {
      innings: 1,
      teamId: "aus",
      runs: score.runs,
      wickets: score.wickets,
      overs: score.overs,
    };
    await waitFor(() => fans.every((fan) => newest(fan)![0]!.score[0]!.runs === score.runs));
    for (const fan of fans)
      expect(newest(fan)![0]).toEqual({ id: "demo", score: [expected], target: null, result: null });
    for (const fan of fans) fan.close();
  });

  it("plays the whole match again, then starts over, and seq goes on", async () => {
    const id = "ind-sa-2024";
    const { db } = app.database;
    const { innings, result } = playAll(id).at(-1)!;
    const length = innings[0]!.deliveries + innings[1]!.deliveries;
    await app.bowlMany(id, length);
    expect((await getMatch(db, id)).state).toMatchObject({ status: "complete", result });

    // The timer leaves the final score up for half a minute. An admin can go on at once.
    const rest = await app.bowl(id, { minGapMs: 5_000 });
    expect("waitMs" in rest && rest.waitMs).toBeGreaterThan(25_000);
    expect(sourceOf("demo").restMs, "the demo match must always be live").toBe(0);
    const next = await app.bowlBall(id);
    expect(next).toMatchObject({
      seq: length + 1,
      round: 2,
      innings: 1,
      ballNumber: "0.1",
      batter: "Rohit Sharma",
    });
    const stored = await getBallsAfter(db, id, 0);
    expect(stored.map((ball) => ball.seq)).toEqual(range(1, length + 1));
    expect(stored[length]).toMatchObject({ label: stored[0]!.label, bowler: stored[0]!.bowler });
  });

  it("answers from the record, and says what the record does not have", async () => {
    const id = "ind-pak-2022";
    const { innings } = playAll(id).at(-1)!;
    await app.bowlMany(id, innings[0]!.deliveries + innings[1]!.deliveries);
    expect(await ask("How many runs has Kohli made?", id)).toMatchObject({
      grounded: true,
      answer: expect.stringContaining("Virat Kohli has 82 off 53 balls with 6 fours and 4 sixes"),
    });
    expect((await ask("Where did Kohli score his runs?", id)).answer).toBe(
      "The record of this match does not say where the balls went.",
    );
    expect((await ask("When was this match played?", id)).answer).toContain(
      "India v Pakistan: T20 World Cup, 23 October 2022, Melbourne. It was really played then",
    );
    expect((await ask("How many runs has Dhoni made?", id)).source).toBe("refusal");
    expect((await ask("How many runs has Kohli made?", "demo")).source).toBe("refusal");
    expect((await ask("Is this a real match?", "demo")).answer).toContain("simulated");
  });

  it("lets an admin bowl the next ball, but not choose it", async () => {
    const token = await adminToken(app);
    const simulate = (body: object) =>
      request(app, "POST", "/api/matches/ind-nz-2026/simulate", { token, body });
    expect((await simulate({ outcome: "6" })).status).toBe(400);
    const { status, body } = await simulate({ count: 2 });
    expect(status).toBe(200);
    expect(body.balls).toHaveLength(2);
  });
});

it("runs all matches at the same time, each at its own pace", async () => {
  const env = { BALL_INTERVAL_MS: "200", REPLAY_INTERVAL_MS: "200" };
  const app = await startTestApp({ autoBowl: true, env });
  const lastSeqs = () =>
    Promise.all(MATCHES.map(async ({ id }) => (await getMatch(app.database.db, id)).lastSeq));
  await waitFor(async () => (await lastSeqs()).every((seq) => seq >= 2), 10_000);
  const seqs = await lastSeqs();
  expect(seqs[0]).toBeGreaterThan(seqs.at(-1)!);
  await app.close();
}, 15_000);

it("knows the record of every real match", () => {
  for (const { id } of REAL) {
    expect(findMatch(id)!.record!.date).toMatch(/^20\d\d-\d\d-\d\d$/);
    expect(sourceOf(id).rounds).toBe(1);
  }
  expect(REAL).toHaveLength(3);
});

it.each([ENGLISH, HINDI])("$language templates never show Latin letters in Hindi, or gaps", (voice) => {
  for (const { id } of REAL) {
    for (const facts of roundFacts(voice.language, { source: sourceOf(id), number: 1 }).values()) {
      for (const variant of range(0, 4)) {
        const line = voice.template(facts, variant);
        expect([line, voice.findProblem(line, facts)]).toEqual([line, null]);
        expect(line).not.toMatch(/null|undefined| {2}| [,.।]/);
        if (voice === HINDI) expect(line).not.toMatch(/[A-Za-z]/);
      }
    }
  }
});
