import { describe, expect, it } from "vitest";
import {
  ALL_PLAYERS,
  applyBall,
  createMatchState,
  MATCH_SCRIPTS,
  nextDelivery,
  type ForcedOutcome,
} from "@krikbuzz/shared";
import { ballFacts, type BallFacts } from "../src/ai/ballFacts";
import { ENGLISH } from "../src/ai/english";
import { HINDI } from "../src/ai/hindi";
import { hindiName } from "../src/ai/hindiWords";
import { range } from "./helpers";

/** One ball from Eshan Bhotkar to Ishvar Talekar. */
const factsFor = (outcome: ForcedOutcome, change: Partial<BallFacts> = {}): BallFacts => ({
  ...ballFacts(nextDelivery(createMatchState("lcl"), 1, outcome)),
  batter: "Ishvar Talekar",
  bowler: "Eshan Bhotkar",
  ...change,
});

const four = factsFor("4", { stroke: "drive", zone: "cover" });
const six = factsFor("6", { stroke: "loft", zone: "long on" });
const block = factsFor("0", { stroke: "block", zone: null });
const missed = factsFor("0", { stroke: "miss", zone: null });
const single = factsFor("1", { stroke: "flick", zone: "midwicket" });
const wide = factsFor("wide", { runs: 1 });
const lbw = factsFor("lbw");
const caught = factsFor("caught", {
  stroke: "loft",
  zone: "long on",
  wicket: { kind: "caught", playerOut: "Ishvar Talekar", fielder: "Zubin Katrak" },
});

describe.each([ENGLISH, HINDI])("$language templates", (voice) => {
  it("pass the same check as the model on every ball of all four scripts", () => {
    let checked = 0;
    for (const { seed, battingFirstTeamId } of MATCH_SCRIPTS) {
      let state = createMatchState(battingFirstTeamId);
      while (state.status === "live") {
        const ball = nextDelivery(state, seed);
        state = applyBall(state, ball);
        const facts = ballFacts(ball);
        for (const variant of range(0, 5)) {
          const line = voice.template(facts, variant);
          expect([line, voice.findProblem(line, facts)]).toEqual([line, null]);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(5_000);
  });
});

describe("English check", () => {
  it.each([
    ["Talekar finds the boundary off Bhotkar!", four],
    ["FOUR! Lovely from Ishvar Talekar, and Bhotkar can only watch.", four],
    ["Talekar drives through extra cover for a boundary.", four],
    ["Cover drive, and what a way to find the rope!", four],
    ["The crowd loves it! 4 runs to Talekar.", four],
    ["That's massive from Talekar, all the way over long-on for six!", six],
    ["Caught by Katrak! Talekar is gone.", caught],
    ["Talekar lofts it to long-on and Zubin Katrak takes the catch.", caught],
    ["Bhotkar beats the bat, and the keeper collects.", missed],
    ["A gentle flick to mid-wicket, and Talekar picks up a single.", single],
    ["Bhotkar strays wide, and the umpire signals it: 1 extra.", wide],
  ])("accepts: %s", (line, facts) => {
    expect(ENGLISH.findProblem(line, facts)).toBeNull();
  });

  it.each([
    ["an invented number", "Talekar moves to 54 with that boundary.", four],
    ["an invented number word", "That is fifty for Talekar with a boundary!", four],
    ["an invented number word again", "Talekar runs three on that flick.", single],
    ["a player not on this ball", "Talekar finds the boundary, and Zaveri smiles.", four],
    ["a player in lower case", "Talekar finds the boundary, watched by zaveri.", four],
    ["a real player", "Talekar hits a boundary like Kohli would.", four],
    ["a real player in lower case", "what a boundary, virat style", four],
    ["the wrong result", "SIX! Talekar sends it all the way.", four],
    ["a wicket that did not happen", "Talekar is caught, a big wicket!", four],
    ["another direction", "Talekar drives through midwicket for a boundary.", four],
    ["another stroke", "Talekar pulls it through cover for a boundary.", four],
    ["a direction when there was none", "Talekar plays to point, no run.", block],
    ["a miss when the ball was blocked", "Talekar misses it completely, no run.", block],
    ["the type of delivery", "Talekar drives the yorker for a boundary.", four],
    ["the speed", "The fastest ball of the day is driven for a boundary.", four],
    ["too much text", `Talekar ${"plays on and on ".repeat(20)}`, four],
    ["a wicket left out", "Talekar looks at the crowd.", caught],
    ["the wrong kind of wicket", "LBW! Talekar has to go.", caught],
    ["a milestone", "Talekar reaches his milestone with a boundary.", four],
    ["a streak", "Another boundary for Talekar, back to back!", four],
    ["a record", "A record for the league, what a boundary.", four],
    ["the state of the match", "Talekar wins the match with a boundary!", four],
    ["the run rate", "The required rate drops after that boundary.", four],
    ["a superlative", "That is the biggest over of the innings.", four],
    ["the role of a player", "The captain Talekar finds the boundary.", four],
    ["a dropped catch", "A chance goes down, and it runs to the boundary.", four],
    ["the weather", "It rained earlier but Talekar finds the boundary.", four],
    ["an appeal", "Bhotkar appeals, but the umpire is not moved.", missed],
    ["a score made of true numbers", "Talekar has 4 now, thanks to that boundary.", four],
    ["a total made of true numbers", "That boundary takes the total to 4.", four],
    ["the bowler as the batter", "Bhotkar smashes Talekar to the boundary!", four],
    ["the batter as the bowler", "Talekar bowls, and it is a boundary.", four],
    ["the wrong player out", "Bhotkar is caught by Katrak, and has to go.", caught],
    ["the wrong catcher", "Katrak is out, caught by Talekar.", caught],
    ["a symbol", "Talekar finds the boundary <b>now</b>", four],
  ])("rejects %s: %s", (_name, line, facts) => {
    expect(ENGLISH.findProblem(line, facts)).not.toBeNull();
  });

  it.each([
    "Three in a row as Talekar finds yet another boundary facing Bhotkar.",
    "Talekar is in fine form, striking Bhotkar cleanly for another 4 runs.",
    "Another boundary follows immediately as Talekar dominates Bhotkar again.",
    "Talekar gets off the mark against Bhotkar with a boundary.",
    "Talekar finishes the over in style by striking another boundary.",
  ])("rejects what Gemini really wrote before the word list: %s", (line) => {
    expect(ENGLISH.findProblem(line, four)).not.toBeNull();
  });

  it("names the word that is wrong", () => {
    expect(ENGLISH.findProblem("Talekar moves to 54 with that boundary.", four)).toContain("54");
    expect(ENGLISH.findProblem("Kohli finds the boundary.", four)).toContain('"kohli"');
  });
});

describe("Hindi check", () => {
  it.each([
    ["तालेकर का कवर की तरफ़ बेहतरीन ड्राइव, चौका!", four],
    ["ईश्वर तालेकर ने भोटकर की गेंद को सीमा रेखा के पार भेजा, 4 रन।", four],
    ["शानदार! ४ रन तालेकर के खाते में।", four],
    ["एक्स्ट्रा कवर से गेंद निकली, और तालेकर के लिए चार रन!", four],
    ["लॉन्ग ऑन के ऊपर से छक्का! दर्शकों ने उठकर ताली बजाई।", six],
    ["लॉंग-ऑन के ऊपर से गेंद गई, पूरे छह रन तालेकर को।", six],
    ["कैच! कात्रक ने गेंद लपकी, तालेकर आउट।", caught],
    ["अंपायर की उंगली उठी, तालेकर एलबीडब्ल्यू आउट!", lbw],
    ["गेंद दूर गई, वाइड का इशारा और 1 रन।", wide],
    ["भोटकर की गेंद को तालेकर ने संभलकर रोका।", block],
    ["गेंद विकेटकीपर के पास, चूक गये तालेकर।", missed],
  ])("accepts: %s", (line, facts) => {
    expect(HINDI.findProblem(line, facts)).toBeNull();
  });

  it.each([
    ["an invented number", "तालेकर का चौका, स्कोर हुआ 54!", four],
    ["an invented number in Devanagari digits", "तालेकर का चौका, स्कोर हुआ ५४!", four],
    ["an invented number word", "तालेकर के पचास पूरे, क्या चौका है!", four],
    ["a milestone", "तालेकर का अर्धशतक, चौके के साथ!", four],
    ["a milestone in other words", "तालेकर की फिफ्टी पूरी, चौके के साथ!", four],
    ["a player not on this ball", "ज़वेरी का कवर की ओर चौका!", four],
    ["the same player spelled without the dot", "जवेरी का कवर की ओर चौका!", four],
    ["a real player", "कोहली जैसा चौका, वाह तालेकर!", four],
    ["a name nobody listed", "सुरेश ने कवर की ओर चौका लगाया!", four],
    ["the wrong result", "तालेकर का छक्का, गेंद दर्शकों में!", four],
    ["a wicket that did not happen", "तालेकर आउट! बड़ा विकेट गिरा।", four],
    ["another direction", "तालेकर का मिडविकेट की ओर चौका!", four],
    ["another stroke", "तालेकर का शानदार पुल, चौका!", four],
    ["the type of delivery", "यॉर्कर पर भी तालेकर का चौका!", four],
    ["the speed", "तेज़ गेंद 140 की रफ़्तार, चौका!", four],
    ["Latin letters", "Talekar का शानदार चौका!", four],
    ["a wicket left out", "तालेकर ने शॉट खेला और देखते रहे।", caught],
    ["the wrong kind of wicket", "तालेकर बोल्ड, गिल्लियां बिखर गईं!", caught],
    ["a streak", "लगातार चौके, तालेकर का जलवा!", four],
    ["one more", "एक और चौका तालेकर के बल्ले से!", four],
    ["a superlative", "मैच का सबसे बड़ा चौका!", four],
    ["the state of the match", "मैच जीत लिया, तालेकर का चौका!", four],
    ["the role of a player", "कप्तान तालेकर का चौका!", four],
    ["a place", "मुंबई के मैदान पर तालेकर का चौका!", four],
    ["a score made of true numbers", "तालेकर का चौका, स्कोर हुआ 4!", four],
    ["the bowler as the batter", "भोटकर का शानदार चौका!", four],
    ["the wrong player out", "कैच! कात्रक आउट, तालेकर ने लपका।", caught],
  ])("rejects %s: %s", (_name, line, facts) => {
    expect(HINDI.findProblem(line, facts)).not.toBeNull();
  });

  it("knows every player by a Hindi name of their own", () => {
    const names = ALL_PLAYERS.map((player) => hindiName(player.name));
    expect(names.join("")).not.toMatch(/[A-Za-z]/);
    expect(new Set(names.flatMap((name) => name.split(" "))).size).toBe(44);
  });

  it("gives the model its facts in Hindi, without Latin letters in any value", () => {
    for (const facts of [four, six, caught, wide, factsFor("noball"), factsFor("runout")]) {
      expect(Object.values(HINDI.brief(facts)).join(" ")).not.toMatch(/[A-Za-z]/);
    }
  });
});

it.each([ENGLISH, HINDI])(
  "the $language model is not told the over, so it cannot write about it",
  (voice) => {
    expect(JSON.stringify(voice.brief({ ...four, ball: "13.4" }))).not.toContain("13.4");
  },
);
