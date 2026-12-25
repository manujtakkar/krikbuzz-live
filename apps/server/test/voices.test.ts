import { describe, expect, it } from "vitest";
import {
  applyBall,
  createMatchState,
  MATCHES,
  MATCH_SCRIPTS,
  nextDelivery,
  type ForcedOutcome,
} from "@krikbuzz/shared";
import { ballFacts, type BallFacts } from "../src/ai/ballFacts";
import { ENGLISH, ENGLISH_EXAMPLES } from "../src/ai/english";
import { HINDI, HINDI_EXAMPLES } from "../src/ai/hindi";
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
  it("pass the same check as the model on every ball, with and without a record of the shot", () => {
    const lines = new Set<string>();
    for (const { seed, battingFirstTeamId } of MATCH_SCRIPTS) {
      let state = createMatchState(battingFirstTeamId);
      while (state.status === "live") {
        const ball = nextDelivery(state, seed);
        state = applyBall(state, ball);
        for (const facts of [ballFacts(ball), ballFacts({ ...ball, shot: null })]) {
          for (const variant of range(0, 7)) {
            const line = voice.template(facts, variant);
            const problem = voice.findProblem(line, facts);
            if (problem) expect([line, problem]).toEqual([line, null]);
            // Nothing is left empty, such as "to null" or "through  for".
            if (/null|undefined| {2}| [,.।]/.test(line)) expect(line).toBe("a complete sentence");
            lines.add(line);
          }
        }
      }
    }
    expect(lines.size).toBeGreaterThan(2_000);
  });
});

it.each([
  ...ENGLISH_EXAMPLES.map(([facts, line]) => ({ line, facts, voice: ENGLISH })),
  ...HINDI_EXAMPLES.map(([facts, line]) => ({ line, facts, voice: HINDI })),
])("the prompt only shows lines that pass the check: $line", ({ line, facts, voice }) => {
  expect(voice.findProblem(line, facts)).toBeNull();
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
    // Lively words that claim nothing. Without them the model fell back on dull lines.
    ["Talekar leans into the drive, and the ball is at the boundary in a flash.", four],
    ["Bhotkar pays the price, as Talekar laces it through cover to the fence.", four],
    ["Boom! Bhotkar can only look up as the ball sails over long on.", six],
    ["Fresh air! Talekar goes for the big one and connects with nothing.", missed],
    ["Ooh, that was close! Bhotkar slips one past Talekar.", missed],
    ["Right on the money from Bhotkar, and Talekar can only block.", block],
    ["Talekar goes big, but only as far as Katrak at long on. Gone!", caught],
    ["Silence in the stands, as Talekar has to walk.", caught],
  ])("accepts: %s", (line, facts) => {
    expect(ENGLISH.findProblem(line, facts)).toBeNull();
  });

  // All of these were on the live site.
  it.each([
    ["The place or the result is four runs as Talekar drives towards cover.", four],
    ["Talekar plays a drive towards cover for 4 runs.", four],
    ["The batter Talekar hits a boundary for four runs.", four],
    ["The result is a boundary by Talekar.", four],
    ["Bhotkar bowls, Talekar plays and results in a dot ball, no run.", block],
    ["Bhotkar bowls a dot ball as Talekar plays a miss.", missed],
    ["Talekar executes a block against Bhotkar.", block],
    ["Bhotkar bowls, Talekar is out caught by Katrak. Wicket!", caught],
  ])("refuses what reads like a report: %s", (line, facts) => {
    expect(ENGLISH.findProblem(line, facts)).toContain("reads like a report");
  });

  it.each([
    ["Nothing doing, and the batter finds no gap.", block],
    ["Talekar times it through cover, and that is four!", four],
  ])("still accepts: %s", (line, facts) => {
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
    ["the hand of a batter", "The right-hander drives it for a boundary.", four],
    ["footwork nobody recorded", "On the front foot, Talekar drives for a boundary.", four],
    [
      "a fielding position nobody recorded",
      "An edge to the slips, and Talekar has a boundary.",
      factsFor("4", { stroke: "edge", zone: null }),
    ],
    ["a full toss", "A full toss, and Talekar drives it for a boundary.", four],
    ["a side of the ground", "Talekar finds the leg side boundary.", four],
    ["a straight drive when the ball went to cover", "Straight past the bowler for a boundary.", four],
    ["a dive nobody recorded", "Cover dives, but it is a boundary.", four],
    ["a second run that was not taken", "Talekar flicks it and comes back for the second.", single],
    ["a run on a boundary", "Good running between the wickets, a boundary.", four],
    ["a near miss that was hit", "So close! Talekar finds the boundary.", four],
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
    ["ज़ोरदार प्रहार, और गेंद लॉन्ग ऑन के ऊपर से दर्शकों की गोद में, छक्का!", six],
    ["भोटकर को दिन में तारे दिखा दिए तालेकर ने, लॉन्ग ऑन के ऊपर से छह रन!", six],
    ["हवा में बल्ला घुमाया तालेकर ने, पर गेंद निकल गई कीपर के पास!", missed],
    ["भोटकर ने बिछाया जाल और तालेकर फंस गए, कात्रक का शानदार कैच।", caught],
    ["ज़ोर की आवाज़ और उंगली ऊपर! तालेकर एलबीडब्ल्यू, भोटकर खुशी से झूम उठे।", lbw],
    // Gemini wrote lines like these, and the check refused them for a harmless word.
    ["डॉट बॉल! भोटकर की गेंद पर तालेकर का ठोस डिफेंस।", block],
    ["वाइड बॉल! अतिरिक्त रन मिला टीम को।", wide],
    ["वाइड गेंद और एक रन जुड़ा।", wide],
    ["डॉट बॉल भोटकर की सटीक गेंद पर तालेकर के खिलाफ़।", block],
    ["जबर्दस्त शॉट! तालेकर का कवर की तरफ ड्राइव, चौका।", four],
    ["गेंद निकल गई, तालेकर बल्ला घुमाने से चूके, कोई रन नहीं।", missed],
    ["तालेकर ने मिडविकेट की तरफ फ़्लिक किया और एक रन पूरा किया।", single],
    ["तालेकर का मिडविकेट की ओर फ़्लिक, और एक रन पूरा हुआ।", single],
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
    ["one more run", "तालेकर के खाते में और एक रन!", single],
    ["one more four", "तालेकर का ड्राइव, और एक चौका!", four],
    ["and one run when there were four", "तालेकर ने ड्राइव किया और एक रन लिया।", four],
    ["a ball left alone", "कोई रन नहीं, तालेकर ने गेंद को जाने दिया।", block],
    ["an appeal nobody recorded", "ज़ोरदार अपील! तालेकर ने डिफ़ेंस किया, रन नहीं।", block],
    ["our note about the batter", "बल्लेबाज़ का नाम तालेकर, कवर की ओर ड्राइव, चौका!", four],
    ["our note about the bowler", "गेंदबाज़ का नाम भोटकर, तालेकर की चूक, कोई रन नहीं।", missed],
    ["our note about the place", "जगह कवर, तालेकर का ड्राइव, चौका!", four],
    ["our note about the shout", "जोश भरी पुकार! तालेकर का ड्राइव, चौका!", four],
    ["a superlative", "मैच का सबसे बड़ा चौका!", four],
    ["the state of the match", "मैच जीत लिया, तालेकर का चौका!", four],
    ["the role of a player", "कप्तान तालेकर का चौका!", four],
    ["a place", "मुंबई के मैदान पर तालेकर का चौका!", four],
    ["a score made of true numbers", "तालेकर का चौका, स्कोर हुआ 4!", four],
    ["the bowler as the batter", "भोटकर का शानदार चौका!", four],
    ["the wrong player out", "कैच! कात्रक आउट, तालेकर ने लपका।", caught],
    ["a fast ball", "भोटकर की तेज़ गेंद, और तालेकर का चौका!", four],
    ["silence when nobody is out", "मैदान में सन्नाटा, तालेकर का चौका!", four],
    ["a mistake nobody recorded", "फ़ील्डर की गलती, और तालेकर का चौका!", four],
    ["a near miss that was hit", "बाल-बाल बचे तालेकर, और चौका!", four],
  ])("rejects %s: %s", (_name, line, facts) => {
    expect(HINDI.findProblem(line, facts)).not.toBeNull();
  });

  it("knows every player by a Hindi name of their own", () => {
    const names = MATCHES.flatMap((match) => match.teams.flatMap((team) => team.players)).map(
      (player) => player.name,
    );
    expect(names.map(hindiName).join("")).not.toMatch(/[A-Za-z]/);
    expect(new Set(names.map(hindiName)).size).toBe(new Set(names).size);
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
