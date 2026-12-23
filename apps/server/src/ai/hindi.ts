import { shortNameOf, type Stroke, type WicketKind, type Zone } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";
import { checkLine } from "./check";
import { exampleBall, listExamples, type Example, type Voice } from "./commentary";
import { HINDI_WORDS, hindiName } from "./hindiWords";
import { fillTemplate, type Templates } from "./templates";

const MAX_LENGTH = 200;

const STROKES: Record<Stroke, string> = {
  drive: "ड्राइव",
  cut: "कट",
  pull: "पुल",
  flick: "फ़्लिक",
  sweep: "स्वीप",
  glance: "ग्लांस",
  loft: "हवाई शॉट",
  edge: "बल्ले का किनारा",
  block: "डिफ़ेंस",
  miss: "चूक",
};
const ZONES: Record<Zone, string> = {
  "fine leg": "फ़ाइन लेग",
  "square leg": "स्क्वेयर लेग",
  midwicket: "मिडविकेट",
  "long on": "लॉन्ग ऑन",
  "long off": "लॉन्ग ऑफ़",
  cover: "कवर",
  point: "पॉइंट",
  "third man": "थर्ड मैन",
};
const DISMISSALS: Record<WicketKind, string> = {
  bowled: "बोल्ड",
  caught: "कैच आउट",
  lbw: "एलबीडब्ल्यू",
  stumped: "स्टंप आउट",
  runout: "रन आउट",
};
const EXTRAS = { wide: "वाइड", noball: "नो-बॉल", bye: "बाई", legbye: "लेग बाई" };

const shortName = (name: string) => hindiName(shortNameOf(name));

function brief(facts: BallFacts): object {
  const { batter, bowler, runs, stroke, zone, extraType, boundary, wicket, freeHit } = facts;
  const outcome = [
    extraType && EXTRAS[extraType],
    boundary && (boundary === 6 ? "छक्का" : "चौका"),
    wicket && `विकेट, ${DISMISSALS[wicket.kind]}`,
    runs > 0 ? `${runs} रन` : "कोई रन नहीं",
  ];
  return {
    batter: shortName(batter),
    bowler: shortName(bowler),
    outcome: outcome.filter(Boolean).join(", "),
    stroke: stroke && STROKES[stroke],
    zone: zone && ZONES[zone],
    ...(freeHit ? { freeHit: "फ़्री हिट" } : {}),
    ...(wicket
      ? { playerOut: shortName(wicket.playerOut), fielder: wicket.fielder && shortName(wicket.fielder) }
      : {}),
  };
}

/** Shown to the model. A test makes sure that each one passes the check for its ball. */
export const HINDI_EXAMPLES: Example[] = [
  [
    exampleBall({ batRuns: 4, boundary: 4, shot: { stroke: "drive", zone: "cover" } }),
    "गोली की तरह निकली गेंद! तालेकर का ड्राइव कवर को चीरता सीमा रेखा के पार।",
  ],
  [
    exampleBall({ batRuns: 4, boundary: 4, shot: { stroke: "pull", zone: "midwicket" } }),
    "तालेकर का ज़ोरदार पुल, मिडविकेट देखता रह गया, और स्टेडियम झूम उठा, चौका!",
  ],
  [
    exampleBall({ batRuns: 6, boundary: 6, shot: { stroke: "loft", zone: "long on" } }),
    "उठाकर मारा, और गेंद लॉन्ग ऑन के ऊपर से दर्शकों की गोद में! तालेकर का छक्का।",
  ],
  [
    exampleBall({ batRuns: 1, shot: { stroke: "flick", zone: "midwicket" } }),
    "कलाई का कमाल, मिडविकेट की ओर हल्का सा फ़्लिक, और दौड़कर एक रन चुरा लिया।",
  ],
  [
    exampleBall({ batRuns: 2, shot: { stroke: "cut", zone: "point" } }),
    "पॉइंट के पास से निकाला तालेकर ने, तेज़ दौड़ और दो रन।",
  ],
  [
    exampleBall({ shot: { stroke: "miss", zone: null } }),
    "बाल-बाल बचे तालेकर! भोटकर की गेंद बल्ले को छकाती हुई निकल गई।",
  ],
  [
    exampleBall({ shot: { stroke: "block", zone: null } }),
    "भोटकर ने सवाल पूछा, तालेकर ने सीधे बल्ले से जवाब दिया। कोई रन नहीं।",
  ],
  [
    exampleBall({ shot: { stroke: "drive", zone: "cover" } }),
    "शॉट में दम था, पर कवर पर फ़ील्डर दीवार बनकर खड़ा है। कोई रन नहीं।",
  ],
  [
    exampleBall({
      wicket: { kind: "caught", playerOutId: "lcl-1", fielderId: "hbh-5" },
      shot: { stroke: "loft", zone: "long on" },
    }),
    "हवा में गई गेंद, लॉन्ग ऑन पर तोलानी तैयार, और कैच! तालेकर चले पवेलियन।",
  ],
  [
    exampleBall({
      wicket: { kind: "bowled", playerOutId: "lcl-1" },
      shot: { stroke: "miss", zone: null },
    }),
    "बिखर गईं गिल्लियां! भोटकर ने तालेकर को बोल्ड किया, और मैदान में सन्नाटा।",
  ],
];

const PROMPT = `You are the voice of a cricket match on Indian radio, speaking Hindi. You get a JSON array of balls.
For each ball say one line of 8 to 18 words that makes the listener see it, as a real commentator would: spoken Hindi,
strong verbs, a little surprise. Do not translate from English.

Good lines, each for the ball before it:
${listExamples(HINDI_EXAMPLES, brief)}

Rules:
- "open" says what the line begins with, so that neighbours sound different.
- Write only in Devanagari, also for cricket words: चौका, छक्का, कवर, ड्राइव. Use no Latin letters.
- Each ball stands alone. You know nothing about other balls, the over, the match or the players' form. So
  never write फिर, लगातार, एक और, पहला, आखिरी, शुरुआत, ओवर, पारी or मैच.
- Write player names exactly as they are given for that ball. Use no other name, and only its own numbers.
- "stroke" is what the batter did and "zone" is where the ball went. When they are given, use them, and never
  any other stroke, direction or fielding position. When they are missing, say nothing about them.
- You do not know the speed or the type of delivery, how the batter moved, or whether a fielder dived.
- If there is a wicket, say how the player got out and name them.
- No emoji.
- When a ball has "refused", your last line for it was turned down for that reason. Write a different one.

A program refuses every line with a word it does not know. It knows words for what happened, when they are
true of that ball: चौका, छक्का, सीमा रेखा, डॉट, विकेट, आउट, कैच, बोल्ड, चूक, वाइड, नो-बॉल, फ़्री हिट and so on.
Besides those and the facts of the ball, it knows only:
${[...HINDI_WORDS.safe].join(" ")}

Reply with only this JSON: {"lines": [{"i": 0, "text": "..."}, ...]} with one entry for every ball.`;

const OPENINGS = ["जोश भरी पुकार", "बल्लेबाज़ का नाम", "गेंद", "गेंदबाज़ का नाम", "जगह या नतीजा"];

const SAYS_OUT = /विकेट|आउट|पवेलियन|बोल्ड|कैच|लपक|एलबीडब्ल्यू|पगबाधा|स्टंपिंग|गिल्लियां|चारों खाने चित|लौटना|चलते बने/;

function findProblem(text: string, facts: BallFacts): string | null {
  if (text.length < 8 || text.length > MAX_LENGTH) return "too short or too long";
  const problem = checkLine(HINDI_WORDS, text, facts);
  if (problem) return problem;
  return facts.wicket && !SAYS_OUT.test(text) ? "it leaves out the wicket" : null;
}

function wordsFor(facts: BallFacts) {
  const { stroke, zone, wicket, runs } = facts;
  return {
    batter: shortName(facts.batter),
    bowler: shortName(facts.bowler),
    fielder: wicket?.fielder ? shortName(wicket.fielder) : "फ़ील्डर",
    out: wicket ? shortName(wicket.playerOut) : "",
    runs: `${runs} रन`,
    // Hindi says these words differently for one run and for more.
    took: runs === 1 ? "लिया" : "लिए",
    came: runs === 1 ? "मिला" : "मिले",
    of: runs === 1 ? "का" : "के",
    shot: stroke ? STROKES[stroke] : "शॉट",
    zone: zone ? ZONES[zone] : "",
  };
}
type Words = ReturnType<typeof wordsFor>;

const PLAIN: Templates<Words>["plain"] = {
  dot: [
    (w) => `कोई रन नहीं, ${w.bowler} की अच्छी गेंद।`,
    (w) => `${w.bowler} ने ${w.batter} को बांधकर रखा। डॉट गेंद।`,
    (w) => `${w.batter} रन नहीं निकाल सके, ${w.bowler} की कसी हुई गेंद।`,
    (w) => `${w.bowler} की गेंद पर ${w.batter} को कोई रन नहीं।`,
  ],
  runs: [
    (w) => `${w.bowler} की गेंद पर ${w.batter} के लिए ${w.runs}।`,
    (w) => `${w.batter} ने आराम से ${w.runs} ${w.took}।`,
    (w) => `अच्छी दौड़, और ${w.batter} के खाते में ${w.runs}।`,
    (w) => `${w.batter} ने गैप ढूंढा, और ${w.runs} ${w.came}।`,
  ],
  four: [
    (w) => `${w.bowler} की गेंद, ${w.batter} का बल्ला, और ये रहे चार रन!`,
    (w) => `चौका! ${w.batter} ने ${w.bowler} की गेंद को सीमा रेखा के पार भेजा।`,
    (w) => `क्या शॉट है! ${w.bowler} देखते रह गए, ${w.batter} का चौका।`,
    (w) => `बल्ले से निकली और सीधे सीमा रेखा के पार, ${w.batter} के चार रन!`,
  ],
  six: [
    (w) => `छक्का! ${w.batter} ने ${w.bowler} की गेंद को दर्शकों के बीच पहुंचाया।`,
    (w) => `ये लगा छक्का! ${w.batter} का क्या शॉट है!`,
    (w) => `आसमान में गई गेंद, और ${w.batter} के पूरे छह रन।`,
    (w) => `${w.bowler} देखते रह गए, गेंद मैदान के बाहर! ${w.batter} का छक्का।`,
  ],
  wide: [
    (w) => `वाइड गेंद। ${w.bowler} की दिशा भटकी, टीम को ${w.runs}।`,
    (w) => `अंपायर का इशारा, वाइड! अतिरिक्त ${w.runs}।`,
    (w) => `${w.batter} ने जाने दिया, और ये वाइड है। ${w.runs} अतिरिक्त।`,
  ],
  noball: [
    (w) => `नो-बॉल! ${w.bowler} की भूल, ${w.runs}, और अब फ़्री हिट।`,
    (w) => `${w.bowler} की नो-बॉल, ${w.runs}। ${w.batter} को मिलेगी फ़्री हिट।`,
  ],
  bye: [
    (w) => `गेंद ${w.batter} और कीपर दोनों को छकाकर निकली, बाई ${w.of} ${w.runs}।`,
    (w) => `बल्ला नहीं लगा, लेकिन टीम को बाई ${w.of} ${w.runs}।`,
  ],
  legbye: [
    (w) => `गेंद ${w.batter} के पैड से लगकर निकली, लेग बाई ${w.of} ${w.runs}।`,
    (w) => `पैड से लगी गेंद, और लेग बाई ${w.of} ${w.runs}।`,
  ],
  bowled: [
    (w) => `बोल्ड! ${w.bowler} ने ${w.batter} की गिल्लियां बिखेर दीं।`,
    (w) => `${w.batter} बोल्ड हो गए! ${w.bowler} को बड़ी कामयाबी।`,
    (w) => `क्या गेंद थी ${w.bowler} की! ${w.batter} क्लीन बोल्ड।`,
  ],
  caught: [
    (w) => `कैच आउट! ${w.fielder} ने गेंद लपकी, और ${w.batter} को लौटना होगा।`,
    (w) => `हवा में गेंद, और ${w.fielder} का कैच! ${w.bowler} को मिला ${w.batter} का विकेट।`,
    (w) => `${w.fielder} ने कोई गलती नहीं की, ${w.batter} कैच आउट!`,
  ],
  "own catch": [
    (w) => `अपनी ही गेंद पर कैच! ${w.bowler} ने खुद लपका, ${w.batter} आउट।`,
    (w) => `${w.batter} का शॉट सीधे ${w.bowler} के हाथों में, कैच आउट!`,
  ],
  lbw: [
    (w) => `एलबीडब्ल्यू! अंपायर की उंगली उठी, और ${w.batter} आउट।`,
    (w) => `गेंद पैड पर, उंगली ऊपर! ${w.batter} एलबीडब्ल्यू, ${w.bowler} को सफलता।`,
  ],
  stumped: [
    (w) => `स्टंपिंग! ${w.fielder} की फुर्ती, और ${w.batter} क्रीज़ से बाहर।`,
    (w) => `पलक झपकते गिल्लियां बिखेर दीं ${w.fielder} ने, ${w.batter} स्टंप आउट!`,
  ],
  runout: [
    (w) => `रन आउट! ${w.fielder} का थ्रो, और ${w.out} क्रीज़ से दूर रह गए।`,
    (w) => `${w.fielder} का कमाल! ${w.out} रन आउट।`,
  ],
};
const WITH_SHOT: Templates<Words>["withShot"] = {
  block: [
    (w) => `${w.batter} ने संभलकर खेला, कोई रन नहीं।`,
    (w) => `${w.bowler} की अच्छी गेंद, ${w.batter} का मज़बूत डिफ़ेंस।`,
    (w) => `सीधे बल्ले से रोका ${w.batter} ने। डॉट गेंद।`,
    (w) => `${w.batter} ने ${w.bowler} की गेंद को पूरा सम्मान दिया, कोई रन नहीं।`,
  ],
  miss: [
    (w) => `चूक गए ${w.batter}! ${w.bowler} की बेहतरीन गेंद।`,
    (w) => `${w.bowler} ने ${w.batter} को छकाया, कोई रन नहीं।`,
    (w) => `बाल-बाल बचे ${w.batter}! ${w.bowler} की गेंद बल्ले के पास से निकली।`,
    (w) => `हवा में बल्ला घुमाया ${w.batter} ने, और गेंद निकल गई।`,
  ],
  fielded: [
    (w) => `${w.zone} की ओर ${w.shot}, लेकिन सीधे फ़ील्डर के पास। कोई रन नहीं।`,
    (w) => `${w.batter} का ${w.shot}, ${w.zone} पर फ़ील्डर मुस्तैद। कोई रन नहीं।`,
    (w) => `${w.zone} पर अच्छी फ़ील्डिंग, ${w.batter} को कोई रन नहीं।`,
  ],
  runs: [
    (w) => `${w.batter} ने ${w.zone} की ओर खेलकर ${w.runs} ${w.took}।`,
    (w) => `${w.zone} की तरफ़ ${w.shot}, और ${w.batter} को ${w.runs}।`,
    (w) => `गेंद ${w.zone} की ओर गई, और ${w.batter} ने दौड़कर ${w.runs} ${w.took}।`,
  ],
  four: [
    (w) => `चौका! ${w.batter} का ${w.zone} की ओर शानदार ${w.shot}।`,
    (w) => `और गेंद सीमा रेखा के पार! ${w.batter} का ${w.zone} की तरफ़ चौका।`,
    (w) => `गोली की तरह निकली ${w.zone} की ओर, ${w.batter} के बल्ले से चौका!`,
    (w) => `क्या टाइमिंग है! ${w.batter} ने ${w.zone} की ओर जड़ा चौका।`,
  ],
  six: [
    (w) => `छक्का! ${w.batter} ने गेंद को ${w.zone} के ऊपर से बाहर भेज दिया।`,
    (w) => `ये लगा छक्का! ${w.zone} के ऊपर से, ${w.batter} का क्या शॉट है!`,
    (w) => `${w.batter} का लंबा शॉट, ${w.zone} के पार, पूरे छह रन।`,
    (w) => `${w.zone} के ऊपर से गेंद सीधे दर्शकों की गोद में! ${w.batter} का छक्का।`,
  ],
};

export const HINDI: Voice = {
  language: "hi",
  prompt: PROMPT,
  openings: OPENINGS,
  brief,
  findProblem,
  template: (facts, variant) =>
    fillTemplate({ plain: PLAIN, withShot: WITH_SHOT }, facts, variant, wordsFor(facts)),
};
