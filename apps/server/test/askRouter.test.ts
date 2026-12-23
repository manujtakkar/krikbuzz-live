import { describe, expect, it } from "vitest";
import { applyBall, createMatchState, currentInnings, nextDelivery } from "@krikbuzz/shared";
import type { AskFunctionName } from "../src/services/askFunctions";
import { routeByKeyword } from "../src/services/askRouter";

/** The Lynx have batted, and the Herons are in the middle of over 12. */
let state = createMatchState("lcl");
while (state.currentInnings === 1 || currentInnings(state).legalBalls < 70) {
  state = applyBall(state, nextDelivery(state, 5));
}

const ZAVERI = { player: "Kabir Zaveri" };
const MERCHANTI = { player: "Adil Merchanti" };

/** Questions as fans ask them, where each must lead, and what must be read from the question. */
const EXPECTED: [AskFunctionName, [question: string, args?: object][]][] = [
  [
    "current_score",
    [
      ["What's the score?"],
      ["score"],
      ["Tell me about the match so far"],
      ["Who is batting right now?"],
      ["Who is on strike?"],
      ["Who is bowling?"],
      ["Who's in?"],
      ["Who is at the crease?"],
      ["Which team is batting?"],
      ["How many wickets have fallen?"],
      ["How many overs have been bowled?"],
      ["What was the first innings score?", { innings: 1 }],
      ["What did Lantern City Lynx score?", { team: "Lantern City Lynx" }],
      ["How many runs did the Lynx make?", { team: "Lantern City Lynx" }],
    ],
  ],
  [
    "what_is_left",
    [
      ["How many overs are left?"],
      ["How many balls remaining in the innings?"],
      ["how many wickets in hand"],
      ["How many wickets do they have left?"],
      ["How many batters are left?"],
      ["Who has not batted yet?"],
      ["Who is still to bat?"],
      ["Who is next to bat?"],
    ],
  ],
  [
    "required_rate",
    [
      ["How many runs are needed?"],
      ["What is the target?"],
      ["What is the required run rate?"],
      ["How many runs are left to win?"],
      ["Is the chase on track?"],
    ],
  ],
  ["run_rate", [["What's the run rate?"], ["What was the run rate in the first innings?", { innings: 1 }]]],
  [
    "top_scorer",
    [
      ["Who is the top scorer?"],
      ["Who has scored the most runs?"],
      ["What's the highest score in this match?"],
      ["Who scored the most runs in the first innings?", { innings: 1 }],
      ["Who is the best batter for the Harbour Herons?", { team: "Harbour Herons" }],
    ],
  ],
  [
    "top_wicket_taker",
    [
      ["Who has the most wickets?"],
      ["Who is the best bowler?"],
      ["best bowler for the Lynx", { team: "Lantern City Lynx" }],
    ],
  ],
  ["best_rates", [["Who has the best strike rate?"], ["Which bowler has the best economy?"]]],
  [
    "count",
    [
      ["Which over had the most runs?", { what: "runs", by: "over" }],
      ["What was the most expensive over?", { by: "over" }],
      ["Which over had the fewest runs?", { by: "over", least: true }],
      ["Which bowler has conceded the most runs?", { what: "runs", by: "bowler" }],
      ["Who has hit the most sixes?", { what: "sixes", by: "batter" }],
      ["Who hit the most 4s?", { what: "fours", by: "batter" }],
      ["Who has the most dot balls?", { what: "dots", by: "bowler" }],
      ["How many dot balls?", { what: "dots" }],
      ["How many dot balls has Zaveri played?", { what: "dots", role: "batter", ...ZAVERI }],
      ["How many dot balls has Lokhil bowled?", { what: "dots", role: "bowler", player: "Arjav Lokhil" }],
      ["Where did Merchanti score his runs?", { by: "area", ...MERCHANTI }],
      ["Which side of the ground is Merchanti hitting to?", { by: "area", ...MERCHANTI }],
      ["How many runs did Zaveri score in the powerplay?", { what: "runs", from: 1, to: 6, ...ZAVERI }],
      ["Who scored the most runs in the powerplay?", { by: "batter", from: 1, to: 6 }],
      ["How many sixes in the last five overs?", { what: "sixes", from: 8, to: 12, innings: 2 }],
      [
        "How many wickets have the Lynx taken?",
        { what: "wickets", role: "bowler", team: "Lantern City Lynx" },
      ],
      [
        "How many dot balls have the Herons bowled?",
        { what: "dots", role: "bowler", team: "Harbour Herons" },
      ],
      [
        "How many dot balls have the Herons played?",
        { what: "dots", role: "batter", team: "Harbour Herons" },
      ],
      ["How many runs have been scored in the match?", { what: "runs", by: undefined, innings: undefined }],
      ["What was the biggest partnership?", { by: "pair" }],
      ["Which pair put on the most runs?", { what: "runs", by: "pair" }],
      ["Which bowler gave the most extras?", { what: "extras", by: "bowler" }],
      ["How many runs did Merchanti score in the last over?", { from: 11, to: 11, innings: 2, ...MERCHANTI }],
      ["How many runs did Zaveri make in the 3rd over?", { from: 3, to: 3, ...ZAVERI }],
      ["Which area does Morwal score most in?", { by: "area", player: "Devan Morwal" }],
      ["Where do the Herons score most of their runs?", { by: "area", team: "Harbour Herons" }],
      ["How many runs came through cover?", { by: "area" }],
      ["Who scored the least runs?", { what: "runs", by: "batter", least: true }],
      ["How many singles?", { what: "singles" }],
      ["Who has faced the most balls?", { what: "balls", by: "batter" }],
      ["Who has bowled the most overs?", { what: "balls", by: "bowler" }],
      [
        "Which batter has hit the most boundaries in the first innings?",
        { what: "boundaries", by: "batter", innings: 1 },
      ],
    ],
  ],
  [
    "score_in_overs",
    [
      ["What was the powerplay score?", { from: 1, to: 6 }],
      ["How many runs in the powerplay?", { from: 1, to: 6 }],
      ["What was the score after 10 overs?", { from: 1, to: 10 }],
      ["What was the score at the halfway stage?", { from: 1, to: 10 }],
      ["What was the score at ten overs in the first innings?", { from: 1, to: 10, innings: 1 }],
      ["What was the score at the end of the 8th over?", { from: 1, to: 8 }],
      ["How many wickets fell in the first six overs?", { from: 1, to: 6 }],
      ["What happened in the last two overs?", { from: 11, to: 12, innings: 2 }],
      ["What happened in overs 5 to 8?", { from: 5, to: 8 }],
      ["How many runs in the last 3 overs?", { from: 10, to: 12, innings: 2 }],
      ["How many runs did the Lynx score in the last 5 overs?", { from: 16, to: 20, innings: 1 }],
    ],
  ],
  ["partnership", [["What's the partnership?"], ["How big is the partnership between the batters?"]]],
  [
    "wicket",
    [
      ["What was the last wicket?", { number: undefined }],
      ["Who just got out?", { number: undefined }],
      ["Who was the last man out?", { number: undefined }],
      ["Who took the first wicket?", { number: 1 }],
      ["When did the 3rd wicket fall?", { number: 3 }],
      ["Which batsman got out first?", { number: 1 }],
      ["Any wickets recently?", { number: undefined }],
    ],
  ],
  [
    "dismissals",
    [
      ["How many catches were taken?"],
      ["Any run outs?"],
      ["How many were bowled out?"],
      ["How many players were out lbw?"],
    ],
  ],
  [
    "milestones",
    [
      ["Has anyone scored a fifty?"],
      ["Any centuries?"],
      ["Who got out for a duck?"],
      ["Any maiden overs?"],
      ["Did anyone take five wickets?"],
    ],
  ],
  [
    "batter_stats",
    [
      ["How many sixes has Merchanti hit?", MERCHANTI],
      ["How did Zaveri get out?", ZAVERI],
      ["Is Merchanti still batting?", MERCHANTI],
      ["Who is better, Merchanti or Zaveri?", { player: "Kabir Zaveri, Adil Merchanti" }],
    ],
  ],
  [
    "bowler_stats",
    [
      ["How many wickets has Lokhil taken?", { player: "Arjav Lokhil" }],
      ["how many runs lokhil gave", { player: "Arjav Lokhil" }],
      ["How many overs has Lokhil got left?", { player: "Arjav Lokhil" }],
    ],
  ],
  ["extras", [["How many extras?"], ["How many wides did the Lynx bowl?"], ["How many no-balls?"]]],
  [
    "boundaries",
    [["How many sixes in this match?"], ["How many boundaries so far?"], ["Which team hit the most sixes?"]],
  ],
  [
    "boundary",
    [
      ["Who hit the last six?", { what: "sixes" }],
      ["who hit the last four", { what: "fours" }],
      ["Who hit the first six?", { what: "sixes", first: true }],
    ],
  ],
  [
    "last_balls",
    [
      ["What happened on the last ball?", { count: 1 }],
      ["Was the last ball a four?", { count: 1 }],
      ["Last 6 balls?", { count: 6 }],
      ["what happened in the last four balls", { count: 4 }],
      ["the last few balls", { count: 6 }],
      ["What just happened?", { count: 6 }],
    ],
  ],
  ["one_ball", [["What happened on ball 3.4?", { over: 4, ball: 4 }]]],
  [
    "over_summary",
    [
      ["What happened in over 5?", { over: 5 }],
      ["What happened in the fifth over of the first innings?", { over: 5, innings: 1 }],
      ["How many runs came in the last over?", { over: 11 }],
      ["How is this over going?", { over: 12 }],
    ],
  ],
  [
    "innings_comparison",
    [
      ["Compare the two innings"],
      ["Which team is winning?"],
      ["Who is ahead right now?"],
      ["Who is winning?"],
      ["Who is leading?"],
    ],
  ],
  ["teams", [["Which teams are playing?"], ["Who is playing?"], ["Who opened the batting?"]]],
  [
    "about_match",
    [
      ["Where is the match being played?"],
      ["When was this match played?"],
      ["Which match is this?"],
      ["What tournament is this?"],
      ["Is this a real match?"],
      ["Is this live?"],
      ["Is this the World Cup final?"],
    ],
  ],
];

describe.each(EXPECTED)("%s", (name, questions) => {
  it.each(questions)("answers %s", (question, args = {}) => {
    const route = routeByKeyword(question, state);
    expect(route).toMatchObject({ name, args });
  });
});

it.each([
  "Who won the toss?",
  "Who is the captain?",
  "Who is the umpire?",
  "Is it raining?",
  "What is a no-ball?",
  "Explain LBW",
  "Who will win?",
  "Who wins this?",
  "What are the chances of a win?",
  "Can the Lynx still win?",
  "Who will bowl the next over?",
  "What's the net run rate?",
  "What is Zaveri's average?",
  "How fast was the last ball?",
  "Who dropped a catch?",
  "Who hit the longest six?",
  "Who bowled the fastest ball?",
  "When is the next match?",
  "Who won the World Cup?",
  "Which match was the best ever?",
])("refuses %s without asking the model", (question) => {
  expect(routeByKeyword(question, state)).toBe("refuse");
});

it.each(["How many runs has Fernandes made?", "Who has scored over 20 runs?", "Tell me a joke"])(
  "does not guess at %s",
  (question) => {
    expect(routeByKeyword(question, state)).toBeNull();
  },
);
