import { ALL_PLAYERS } from "@krikbuzz/shared";

/** What a piece of AI text is allowed to mention. */
export interface AllowedFacts {
  /** Full names of players and teams. Any part of a name may be used alone. */
  names: string[];
  numbers: number[];
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  nil: 0,
  one: 1,
  single: 1,
  two: 2,
  couple: 2,
  double: 2,
  brace: 2,
  three: 3,
  triple: 3,
  four: 4,
  fours: 4,
  five: 5,
  six: 6,
  sixes: 6,
  sixer: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  century: 100,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  dozen: 12,
  duck: 0,
  hat: 3,
};

/**
 * Ordinary words that may start a sentence with a capital letter. A capitalised word that is neither
 * here nor in the facts could be an invented name, so the text is rejected. Failing closed only costs
 * a retry or a template line.
 */
const SENTENCE_WORDS = new Set(
  `a after again all an and another any as at away back bad batter beaten big bowler brave brilliant but by
  calm careful cheers chance clean clears close confident controlled costly crisp crucial crowd dead defended
  disaster dismissed dot down drama early easy edge end excellent excitement extra extras fielders finally fine
  for free from full gone good great gritty hard he heartbreak here his hit huge in innings it its just keeper
  late leg legal lbw look lovely massive maximum mix more moves nice no not nothing now off oh on only out over
  patient penalty perfect placed play pressure pure quick quiet quietly relief run runs safe safely scampered
  score sees sensible sent sharp shot simple slow smart smashed so solid some start steady still straight strike
  strong struck stumped stumps superb swings taken takes tension terrific that the their there they this tidy
  tight tough trouble turned up vital wait walks wasteful watchful well what when wicket wide wild with work
  yes batting bowling chasing chase defending despite every led once set together until while boundary boundaries
  bowled caught catch noball both victory defeat match team tied won winning losing final target top`
    .split(/\s+/)
    .concat(Object.keys(NUMBER_WORDS)),
);

const rosterNameParts = new Set(ALL_PLAYERS.flatMap((player) => player.name.toLowerCase().split(" ")));

/**
 * Checks AI text against the facts it was given. Every number, number word, player name and other
 * capitalised name must come from the facts. Returns the first problem, or null when the text is safe.
 */
export function findUngroundedClaim(text: string, facts: AllowedFacts): string | null {
  const numbers = new Set(facts.numbers);
  const names = new Set(facts.names.flatMap((name) => name.toLowerCase().split(" ")));

  for (const [digits] of text.matchAll(/\d+(?:\.\d+)?/g)) {
    if (!numbers.has(Number(digits))) return `number ${digits}`;
  }

  // A new sentence starts at the beginning and after . ! ? : or an opening quote or dash.
  for (const match of text.matchAll(/[A-Za-z]+(?:['’][a-z]+)?/g)) {
    const word = match[0].replace(/['’][a-z]+$/, "");
    const lower = word.toLowerCase();
    if (names.has(lower)) continue;
    if (rosterNameParts.has(lower)) return `player ${word}`;
    const value = NUMBER_WORDS[lower];
    if (value !== undefined && !numbers.has(value)) return `number word "${word}"`;
    if (/^[A-Z]/.test(word)) {
      const startsSentence = /(^|[.!?:"“—–-]\s*)$/.test(text.slice(0, match.index));
      const isShouted = word.length > 1 && word === word.toUpperCase();
      if ((!startsSentence && !isShouted) || !SENTENCE_WORDS.has(lower)) return `name ${word}`;
    }
  }
  return null;
}
