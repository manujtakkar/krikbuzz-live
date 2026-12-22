import type { Stroke, WicketKind, Zone } from "@krikbuzz/shared";
import { occasionOf, surname, type BallFacts, type Occasion } from "./ballFacts";
import { checkLine } from "./check";
import type { Voice } from "./commentary";
import { HINDI_WORDS, hindiName } from "./hindiWords";

const MAX_LENGTH = 200;

const PROMPT = `You write one-line live cricket commentary in Hindi, in the style of Indian radio.
You get a JSON array of balls. For each one write a lively sentence of 6 to 16 words.

Rules:
- Write only in Devanagari, also for cricket words: चौका, छक्का, कवर, ड्राइव. Use no Latin letters.
- Each ball stands alone. You know nothing about other balls, the over, the match or the players' form. So
  never write फिर, लगातार, एक और, पहला, आखिरी, शुरुआत, ओवर, पारी or मैच.
- Write player names exactly as they are given for that ball. Use no other name.
- Use only its own numbers, as digits.
- "stroke" is what the batter did and "zone" is where the ball went. Mention them when they are given, and
  never any other stroke, direction or fielding position.
- You do not know the speed or the type of delivery, so do not mention them.
- If there is a wicket, say how the player got out and name them.
- Vary the openings. No emoji.
- When a ball has "refused", your last line for it was turned down for that reason. Write a different one.

A program refuses every line with a word it does not know. It knows words for what happened, when they are
true of that ball: चौका, छक्का, सीमा रेखा, डॉट, विकेट, आउट, कैच, बोल्ड, चूक, वाइड, नो-बॉल, फ़्री हिट and so on.
Besides those and the facts of the ball, it knows only:
${[...HINDI_WORDS.safe].join(" ")}

Reply with only this JSON: {"lines": [{"i": 0, "text": "..."}, ...]} with one entry for every ball.`;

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

function brief(facts: BallFacts): object {
  const { batter, bowler, runs, stroke, zone, extraType, boundary, wicket, freeHit } = facts;
  const extra = { wide: "वाइड", noball: "नो-बॉल", bye: "बाई", legbye: "लेग बाई" };
  const outcome = [
    extraType && extra[extraType],
    boundary && (boundary === 6 ? "छक्का" : "चौका"),
    wicket && `विकेट, ${DISMISSALS[wicket.kind]}`,
    runs > 0 ? `${runs} रन` : "कोई रन नहीं",
  ];
  return {
    batter: hindiName(batter),
    bowler: hindiName(bowler),
    outcome: outcome.filter(Boolean).join(", "),
    stroke: stroke && STROKES[stroke],
    zone: zone && ZONES[zone],
    ...(freeHit ? { freeHit: "फ़्री हिट" } : {}),
    ...(wicket
      ? { playerOut: hindiName(wicket.playerOut), fielder: wicket.fielder && hindiName(wicket.fielder) }
      : {}),
  };
}

function findProblem(text: string, facts: BallFacts): string | null {
  if (text.length < 8 || text.length > MAX_LENGTH) return "too short or too long";
  const problem = checkLine(HINDI_WORDS, text, facts);
  if (problem) return problem;
  const saysOut = /विकेट|आउट|पवेलियन|बोल्ड|कैच|लपक|एलबीडब्ल्यू|पगबाधा|स्टंपिंग/.test(text);
  return facts.wicket && !saysOut ? "it leaves out the wicket" : null;
}

function wordsFor(facts: BallFacts) {
  const { stroke, zone, wicket, runs } = facts;
  const last = (name: string) => hindiName(surname(name));
  return {
    batter: last(facts.batter),
    bowler: last(facts.bowler),
    fielder: wicket?.fielder ? last(wicket.fielder) : "फ़ील्डर",
    out: wicket ? last(wicket.playerOut) : "",
    runs: `${runs} रन`,
    // Hindi says "took" and "of" differently for one run and for more.
    took: runs === 1 ? "लिया" : "लिए",
    of: runs === 1 ? "का" : "के",
    shot: stroke ? STROKES[stroke] : "शॉट",
    zone: zone ? ZONES[zone] : "मैदान",
  };
}
type Words = ReturnType<typeof wordsFor>;

const TEMPLATES: Record<Exclude<Occasion, "dot">, ((w: Words) => string)[]> = {
  runs: [
    (w) => `${w.batter} ने ${w.zone} की ओर खेलकर ${w.runs} ${w.took}।`,
    (w) => `${w.zone} की तरफ़ ${w.shot}, और ${w.batter} को ${w.runs}।`,
    (w) => `${w.bowler} की गेंद पर ${w.batter} के लिए ${w.runs}।`,
  ],
  four: [
    (w) => `चौका! ${w.batter} का ${w.zone} की ओर शानदार ${w.shot}।`,
    (w) => `और गेंद सीमा रेखा के पार! ${w.batter} का ${w.zone} की तरफ़ चौका।`,
    (w) => `${w.bowler} की गेंद, ${w.batter} का ${w.shot}, और ये रहे चार रन!`,
  ],
  six: [
    (w) => `छक्का! ${w.batter} ने गेंद को ${w.zone} के ऊपर से बाहर भेज दिया।`,
    (w) => `ये लगा छक्का! ${w.zone} के ऊपर से, ${w.batter} का क्या शॉट है!`,
    (w) => `${w.batter} का लंबा शॉट, ${w.zone} के पार, पूरे छह रन।`,
  ],
  wide: [
    (w) => `वाइड गेंद। ${w.bowler} की दिशा भटकी, टीम को ${w.runs}।`,
    (w) => `अंपायर का इशारा, वाइड! अतिरिक्त ${w.runs}।`,
  ],
  noball: [
    (w) => `नो-बॉल! ${w.bowler} का पैर रेखा के बाहर, ${w.runs}, और अब फ़्री हिट।`,
    (w) => `${w.bowler} की नो-बॉल, ${w.runs}। ${w.batter} को मिलेगी फ़्री हिट।`,
  ],
  bye: [(w) => `गेंद ${w.batter} और कीपर दोनों को छकाकर निकली, बाई ${w.of} ${w.runs}।`],
  legbye: [(w) => `गेंद ${w.batter} के पैड से लगकर निकली, लेग बाई ${w.of} ${w.runs}।`],
  bowled: [
    (w) => `बोल्ड! ${w.bowler} ने ${w.batter} की गिल्लियां बिखेर दीं।`,
    (w) => `${w.batter} बोल्ड हो गए! ${w.bowler} को बड़ी कामयाबी।`,
  ],
  caught: [
    (w) => `कैच आउट! ${w.fielder} ने गेंद लपकी, और ${w.batter} को लौटना होगा।`,
    (w) => `हवा में गेंद, और ${w.fielder} का कैच! ${w.bowler} को मिला ${w.batter} का विकेट।`,
  ],
  lbw: [(w) => `एलबीडब्ल्यू! अंपायर की उंगली उठी, और ${w.batter} आउट।`],
  stumped: [(w) => `स्टंपिंग! ${w.fielder} की फुर्ती, और ${w.batter} क्रीज़ से बाहर।`],
  runout: [
    (w) => `रन आउट! ${w.fielder} का थ्रो, और ${w.out} क्रीज़ से दूर रह गए।`,
    (w) => `तालमेल में गड़बड़ी, और ${w.out} रन आउट। ${w.fielder} का कमाल।`,
  ],
};
const DOTS: Record<"block" | "miss" | "fielded", ((w: Words) => string)[]> = {
  block: [
    (w) => `${w.batter} ने संभलकर खेला, कोई रन नहीं।`,
    (w) => `${w.bowler} की अच्छी गेंद, ${w.batter} का मज़बूत डिफ़ेंस।`,
  ],
  miss: [
    (w) => `चूक गए ${w.batter}! ${w.bowler} की बेहतरीन गेंद।`,
    (w) => `${w.bowler} ने ${w.batter} को छकाया, कोई रन नहीं।`,
  ],
  fielded: [
    (w) => `${w.zone} की ओर ${w.shot}, लेकिन सीधे फ़ील्डर के पास। कोई रन नहीं।`,
    (w) => `${w.batter} का ${w.shot}, ${w.zone} पर फ़ील्डर मुस्तैद। कोई रन नहीं।`,
  ],
};

function template(facts: BallFacts, variant: number): string {
  const occasion = occasionOf(facts);
  const { stroke } = facts;
  const options =
    occasion === "dot"
      ? DOTS[stroke === "block" || stroke === "miss" ? stroke : "fielded"]
      : TEMPLATES[occasion];
  return options[variant % options.length]!(wordsFor(facts));
}

export const HINDI: Voice = { language: "hi", prompt: PROMPT, brief, findProblem, template };
