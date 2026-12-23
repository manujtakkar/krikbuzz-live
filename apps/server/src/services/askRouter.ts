import { currentInnings, type InningsState, type MatchState } from "@krikbuzz/shared";
import type { AskFunctionName } from "./askFunctions";
import { findPlayers, findTeam, inningsOf, nameWords } from "./askWords";

/** A function with its arguments, a refusal, or null when these rules do not know. */
export type Route = { name: AskFunctionName; args?: Record<string, unknown> } | "refuse" | null;

/** "When was this match played?" We know that, although other questions about dates and events are refused. */
const ABOUT_MATCH = [
  /\b(which|what) (match|game|event|tournament|series|venue|stadium|ground|city) (is|was) (this|it)\b/,
  /\b(when|where) (is|was) (this|the) (match|game)\b|\b(when|where) (is|was) (this|it) (being )?played\b/,
  /\bis (this|it) (match |game )?(a |the )?(real|live|replay|recorded|invented|world cup|final)\b/,
];
/** Predictions, other matches, things we do not store, and explanations. */
const OUT_OF_SCOPE = [
  /\bwho (will|is going to|is gonna)\b|\b(will|can|could|might|should|would|do you think)\b.*\b(win|lose)\b/,
  /\bwho('?s| is)? (wins|win)\b/,
  /\bwill\b.*\b(score|hit|get|take|be out)\b/,
  /\b(predict|prediction|forecast|odds|betting|bet|chance|chances|probability|favou?rites?|likely)\b/,
  /\b(yesterday|tomorrow|career|history|record|ever|all[- ]time|previous match|last match|next match|last game|next game|season|tournament|series|ranking|rankings|(19|20)\d\d)\b/,
  /\b(toss|captain|umpires?|coach|weather|rain(ing|s)?|stadium|venue|tickets?|averages?|nrr|net run[- ]?rate)\b/,
  /\bhow (fast|far|long|old|tall)\b|\b(speed|kph|mph|met(re|er)s)\b/,
  /\b(dropped|longest|fastest (ball|delivery|bowler))\b/,
  /^what('s| is| are) (a|an) |^(explain|define|what does) (an? |the )?[\w-]+( mean)?\??$/,
];
/** Well-known teams and players. A question about one that is not in this match is about another match. */
const ELSEWHERE = [
  /\b(ipl|bcci|icc|psl|bbl|world cup|test match|odi|ashes|india|pakistan|australia|england|new zealand|south africa|sri lanka|bangladesh|afghanistan|west indies|csk|rcb|kkr|srh|chennai|mumbai|bangalore|bengaluru|kolkata|delhi|hyderabad|rajasthan|punjab|gujarat|lucknow)\b/,
  /\b(kohli|virat|rohit|dhoni|sachin|tendulkar|bumrah|jadeja|ashwin|pandya|rahul|gill|pant|siraj|shami|sehwag|ganguly|dravid|kapil|gavaskar|smriti|mandhana|harmanpreet|root|stokes|smith|warner|cummins|starc|maxwell|babar|afridi|rashid|williamson|boult|rabada|lara|warne|ponting|bradman|messi|ronaldo)\b/,
];

const LATEST = "last|latest|recent|previous|past";
/** "Over 5" or "the 5th over", but not "scored over 20". */
const ONE_OVER =
  /(?<!(?:scored|made|hit|got|than) )\bover (?:number |no\.? ?)?(\d+)\b|\b(\d+)(?:st|nd|rd|th) over\b/;
/** "Where", "which side", or a place on the ground. */
const AREA =
  /\bwhere\b.*\b(runs?|scor|hit|shots?|boundar|fours|sixes)|\b(which|what) (area|part|side|direction)\b.*\b(scor|hit|runs|ground)|\b(fine leg|square leg|mid-?wicket|long[- ]o(n|ff)|covers?|third man)\b/;

/** Which words lead to which function. The first match wins, so special questions stand above general ones. */
const ROUTES: [RegExp, AskFunctionName][] = [
  [/\bpartnership\b/, "partnership"],
  [
    /\b(fift(y|ies)|half[- ]centur(y|ies)|centur(y|ies)|hundreds?|ducks?|maidens?|5[- ]wickets?|fifers?)\b/,
    "milestones",
  ],
  [/\b(caught|catch(es)?|lbws?|stump(ed|ings?)|run[- ]?outs?|bowled out)\b/, "dismissals"],
  [/\b(strike rate|economy|economical)\b/, "best_rates"],
  [new RegExp(`\\b(1st|${LATEST}) (six|four|boundary)\\b`), "boundary"],
  [new RegExp(`\\b(${LATEST}|\\d+(st|nd|rd|th)) (wicket|dismissal|man|batter|batsman)\\b`), "wicket"],
  [/\bwho (just )?(got|was|is) out\b|\bout 1st\b/, "wicket"],
  [
    /\b(overs?|balls?|wickets?|batters?|batsmen)\b.*\b(left|remain(s|ing)?|in hand|to go|to come)\b/,
    "what_is_left",
  ],
  [/\b(not|still to|yet to|next to|next) (bat|batted)\b/, "what_is_left"],
  [/\bany wickets?\b/, "wicket"],
  [
    /\b(required?|needs?|needed|to win|chas(e|ing)|target|asking rate|rrr)\b|\bruns\b.*\b(left|remaining)\b/,
    "required_rate",
  ],
  [/\brun[- ]?rate\b|\bcrr\b|\bper over\b/, "run_rate"],
  [
    /\b(who|which team)('s| is) (leading|ahead|on top)\b|\bwhich (team|side)\b.*\bruns\b/,
    "innings_comparison",
  ],
  [/\b(compare|comparison|versus|vs|same stage|ahead|behind|winning)\b/, "innings_comparison"],
  [
    /\b(most|top|best|highest|leading) (wickets?|bowler)|\bwicket[- ]taker\b|\bbest bowling\b/,
    "top_wicket_taker",
  ],
  [/\b(top|highest|leading|best|most) (run[- ]?)?(scorer|score|runs|batter|batsman)\b/, "top_scorer"],
  [/\b(extras?|wides?|no[- ]?balls?|byes?|leg[- ]?byes?)\b/, "extras"],
  [new RegExp(`\\b(${LATEST}) (few )?(\\d+ )?(balls?|deliver(y|ies))\\b`), "last_balls"],
  [/\bjust happened\b/, "last_balls"],
  [/\b(fours|sixes|[46]s|boundary|boundaries)\b/, "boundaries"],
  [/\b\d+\.\d\b/, "one_ball"],
  [new RegExp(`${ONE_OVER.source}|\\b(this|current|${LATEST}) over\\b`), "over_summary"],
  [/\b(which|what|2) teams\b|\bteams are\b|\bwho('s| is| are) playing\b|\bwho batted 1st\b/, "teams"],
  [/\bopen(ed|ers?)\b|\bopening (pair|batters)\b/, "teams"],
  [/\b(score|scorecard|result|who won|how many (runs|wickets|overs))\b/, "current_score"],
  [
    /\b(batting|bowling|on strike|at the crease|happening|summary|finished|so far)\b|^who('s| is| are) in\b/,
    "current_score",
  ],
];

/** The keyword router. It answers common questions at once and costs no AI request. */
export function routeByKeyword(question: string, state: MatchState): Route {
  const text = simplify(question);
  if (ABOUT_MATCH.some((pattern) => pattern.test(text))) return { name: "about_match", args: {} };
  if (OUT_OF_SCOPE.some((pattern) => pattern.test(text))) return "refuse";
  const known = nameWords(state);
  const others = text.replace(/[a-z]+/g, (word) => (known.has(word) ? "" : word));
  if (ELSEWHERE.some((pattern) => pattern.test(others))) return "refuse";

  const args = readArguments(text, state);
  const { player, team, role, what, by, from } = args;
  if (!player && mentionsUnknownName(question, text, known)) return null;

  // The scorecard has the runs and wickets of each over. Anything finer is counted on the balls.
  const isTotal = !player && !by && (!what || what === "runs" || what === "wickets");
  if (from && isTotal) return { name: "score_in_overs", args };
  const isWholeMatch = /\bhow many (runs|wickets)\b.*\bin (the|this) match\b/.test(text);
  const isTeamBowling = team !== undefined && role === "bowler" && what !== undefined;
  if (by || from || what === "dots" || what === "singles" || isWholeMatch || isTeamBowling) {
    return { name: "count", args };
  }
  if (player) return { name: role === "bowler" ? "bowler_stats" : "batter_stats", args };
  const name = ROUTES.find(([pattern]) => pattern.test(text))?.[1];
  return name ? { name, args } : null;
}

/** Everything in a question that a function may want to know. Each function takes what its schema has. */
function readArguments(text: string, state: MatchState) {
  const players = findPlayers(text, state);
  const team = findTeam(text, state)?.name;
  const innings = /\b1st innings\b|\binnings 1\b/.test(text)
    ? 1
    : /\b2nd innings\b|\binnings 2\b/.test(text)
      ? 2
      : undefined;
  // "The last 5 overs" means those of the innings in question, or else of the one being played.
  const about = (innings || team ? inningsOf(state, { innings, team })[0] : null) ?? currentInnings(state);
  const oneOver = readOneOver(text, about);
  const range = readRange(text, about) ?? (players.length > 0 ? oneOver : null);
  const what = readThing(text);
  const ball = /\b(\d+)\.(\d)\b/.exec(text);
  const count =
    /\b(\d+) (?:balls|deliveries)\b/.exec(text)?.[1] ?? (/\b(ball|delivery)\b/.test(text) ? 1 : 6);
  const wicket = /\b(\d+)(?:st|nd|rd|th) (?:wicket|man|batter|batsman)\b|\bout (1)st\b/.exec(text);
  return {
    player: players.map((each) => each.name).join(", ") || undefined,
    role: isAboutBowling(text, state, players[0]?.id) ? "bowler" : "batter",
    team,
    innings: innings ?? range?.innings,
    from: range?.from,
    to: range?.to,
    over: ball ? Number(ball[1]) + 1 : oneOver?.from,
    ball: ball ? Number(ball[2]) : undefined,
    count: Math.min(12, Math.max(1, Number(count))),
    number: wicket ? Number(wicket[1] ?? wicket[2]) : undefined,
    first: /\b1st (six|four|boundary)\b/.test(text),
    least: /\b(least|fewest|lowest|cheapest)\b/.test(text),
    what,
    by: readGroup(text, what, range !== null),
  };
}

const NUMBERS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const ORDINALS =
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(
    " ",
  );
const ORDINAL_WORD = new RegExp(`\\b(${ORDINALS.join("|")})\\b`, "g");
/** "Six balls" is a number, but "the last six" is a shot. */
const NUMBER_WORD = new RegExp(
  `\\b(${NUMBERS.join("|")})(?=[ -](?:balls?|overs?|deliver|wickets?|runs?))|(?<=\\bover )(${NUMBERS.join("|")})\\b`,
  "g",
);

/** "After ten overs of the second innings" becomes "after 10 overs of the 2nd innings". */
function simplify(question: string): string {
  return question
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(ORDINAL_WORD, (word) => {
      const number = ORDINALS.indexOf(word) + 1;
      return `${number}${["st", "nd", "rd"][number - 1] ?? "th"}`;
    })
    .replace(NUMBER_WORD, (word) => String(NUMBERS.indexOf(word)));
}

/** What the question wants to have counted. */
function readThing(text: string): string | undefined {
  const things: [RegExp, string][] = [
    [/\bboundar(y|ies)\b|\bfours and sixes\b/, "boundaries"],
    [/\bsix(es)?\b|\b6s\b/, "sixes"],
    [/\bfours?\b|\b4s\b/, "fours"],
    [/\bsingles\b/, "singles"],
    [/\bdots?\b/, "dots"],
    [/\bwickets?\b/, "wickets"],
    [/\bextras?\b/, "extras"],
    [/\bruns?\b|\bscored?\b/, "runs"],
    [/\b(most|fewest|least) (balls|overs)\b|\bfaced\b/, "balls"],
  ];
  return things.find(([pattern]) => pattern.test(text))?.[1];
}

/** What the question wants to compare. Nothing when the scorecard has the answer. */
function readGroup(text: string, what: string | undefined, hasRange: boolean): string | undefined {
  const has = (pattern: RegExp) => pattern.test(text);
  if (has(AREA)) return "area";
  if (!has(/\b(most|highest|biggest|best|top|least|fewest|lowest|cheapest)\b/)) return undefined;
  if (has(/\b(which|what|expensive|biggest|best|cheapest|scoring) over\b|\bin (an|1|a single) over\b/)) {
    return "over";
  }
  if (has(/\b(partnership|pair|stand)\b/)) return "pair";
  if (has(/\b(which|what) (team|side)\b/)) return undefined;
  if (has(/\b(conceded|leaked|expensive|gave away|given away)\b/)) return "bowler";

  const isOnScorecard = (what === "runs" || what === "wickets") && !hasRange && !has(/\b(least|fewest)\b/);
  if (!what || isOnScorecard) return undefined;
  return ["wickets", "dots", "extras"].includes(what) || has(/\bbowle[rd]\b/) ? "bowler" : "batter";
}

interface Range {
  from: number;
  to: number;
  /** Set for "the last 5 overs", because those are in one innings only. */
  innings?: number;
}

/** "In the powerplay", "after 10 overs", "overs 5 to 8" or "in the last 5 overs". */
function readRange(text: string, about: InningsState): Range | null {
  if (/\bpower ?-?play\b/.test(text)) return { from: 1, to: 6 };
  if (/\bhalf ?-?way\b/.test(text)) return { from: 1, to: 10 };
  if (/\bmiddle overs\b/.test(text)) return { from: 7, to: 15 };
  if (/\bdeath\b/.test(text)) return { from: 16, to: 20 };
  const between = /\bovers? (\d+) ?(?:to|and|-|through) ?(\d+)\b/.exec(text);
  if (between) return { from: Number(between[1]), to: Number(between[2]) };
  const recent = new RegExp(`\\b(?:final|${LATEST}) (\\d+) overs\\b`).exec(text);
  if (recent) {
    const latest = about.overs.at(-1)?.over ?? 1;
    return { from: Math.max(1, latest - Number(recent[1]) + 1), to: latest, innings: about.number };
  }
  const start =
    /\b(?:1st|after|at|in|by|within|of) (?:the )?(?:1st )?(\d+) overs?\b/.exec(text) ??
    /\b(?:after|end of) (?:the )?over (\d+)\b/.exec(text) ??
    /\b(?:after|end of) (?:the )?(\d+)(?:st|nd|rd|th) over\b/.exec(text);
  return start && { from: 1, to: Number(start[1]) };
}

/** "Over 5", "the 5th over", "this over" or "the last over", which means the last finished one. */
function readOneOver(text: string, about: InningsState): Range | null {
  const named = ONE_OVER.exec(text);
  if (named) return { from: Number(named[1] ?? named[2]), to: Number(named[1] ?? named[2]) };
  const which = new RegExp(`\\b(this|current|${LATEST}) over\\b`).exec(text)?.[1];
  if (!which) return null;
  const finished =
    which === "this" || which === "current" ? undefined : about.overs.findLast((each) => each.complete);
  const { over } = finished ?? about.overs.at(-1) ?? { over: 1 };
  return { from: over, to: over, innings: about.number };
}

function isAboutBowling(text: string, state: MatchState, playerId?: string): boolean {
  if (!playerId) return /\b(bowl|bowled|conceded?|took|taken?|gave|given away)\b/.test(text);
  if (/\b(was|were|got|get|been) (\w+ ){0,2}(bowled|out|dismissed|caught|stumped|lbw)\b/.test(text))
    return false;
  if (
    /\b(how many overs|bowl|bowled|bowling|wickets?|economy|conceded?|gave|given|figures|spell|maidens?)\b/.test(
      text,
    )
  )
    return true;
  const isBatting =
    /\b(runs?|score|scored|bat|batted|batting|batter|strike rate|fours|sixes|boundar(y|ies)|faced|hit|hitting|out|dismissed)\b/;
  if (isBatting.test(text)) return false;
  return state.innings.some((innings) => innings.bowlers.some((card) => card.playerId === playerId));
}

/** Words that may follow "runs has ..." without being the name of a person. */
const NOT_A_NAME = new Set(
  `the this that they he she we it i you his her him them their its both each every been batting bowling team teams side innings first
  second current match game over overs our all any a an far extras wides fallen made scored hit there batter
  batters bowler bowlers last to in on so now openers total have had has did been won taken got conceded given
  left remaining needed required anyone anybody someone somebody one powerplay score scores runs wicket wickets
  ball balls boundary boundaries fours sixes target partnership rate`.split(/\s+/),
);

/** "How many runs has Smith made?" must not be answered with the team score. */
function mentionsUnknownName(question: string, text: string, names: Set<string>): boolean {
  const isKnown = (word: string) => names.has(word) || NOT_A_NAME.has(word);
  const subject =
    /\b(?:runs?|wickets?|balls?|overs?|score|fours|sixes)\b.*?\b(?:has|have|had|did|by|of|for)\s+([a-z]+)/.exec(
      text,
    )?.[1];
  if (subject && !isKnown(subject)) return true;
  // A capitalised word that does not start a sentence is usually a name. Skip questions in capitals.
  if (question === question.toUpperCase()) return false;
  return [...question.matchAll(/(?<=[^.?!\s"]\s+)[A-Z][a-z]+/g)].some(
    ([word]) => !isKnown(word.toLowerCase()),
  );
}
