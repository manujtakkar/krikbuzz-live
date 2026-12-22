/**
 * A local filter for English and Hinglish abuse. It compares whole words, not parts of words, so
 * "class", "Dickson" and "peacock" are safe. Cricket words that sound rude are simply not listed;
 * neither is "chakka", which means a six.
 */

const ABUSIVE_WORDS = [
  // English
  "fuck",
  "fucks",
  "fucker",
  "fuckers",
  "fucked",
  "fucking",
  "fuckin",
  "fuk",
  "fck",
  "fuq",
  "motherfucker",
  "motherfucking",
  "mofo",
  "shit",
  "shits",
  "shitty",
  "bullshit",
  "shithead",
  "bitch",
  "bitches",
  "bastard",
  "bastards",
  "ass",
  "asses",
  "asshole",
  "assholes",
  "arsehole",
  "dick",
  "dickhead",
  "dicks",
  "cunt",
  "cunts",
  "whore",
  "whores",
  "slut",
  "sluts",
  "nigger",
  "niggers",
  "nigga",
  "niggas",
  "faggot",
  "faggots",
  "fag",
  "retard",
  "retards",
  "retarded",
  "wanker",
  "wankers",
  "twat",
  "prick",
  "pussy",
  "cocksucker",
  "rapist",
  "rape",
  "paki",
  "pakis",
  "tranny",
  "kys",
  "stfu",
  "porn",
  "blowjob",
  // Hinglish
  "chutiya",
  "chutiye",
  "chutiyo",
  "chutiyapa",
  "chutia",
  "chutya",
  "chut",
  "choot",
  "chootiya",
  "madarchod",
  "madarchodh",
  "maderchod",
  "madharchod",
  "madarjaat",
  "behenchod",
  "bhenchod",
  "bhenchodh",
  "behnchod",
  "bahenchod",
  "benchod",
  "banchod",
  "bhosdi",
  "bhosdike",
  "bhosdika",
  "bhosadike",
  "bhosdiwale",
  "bhosadiwale",
  "bhosda",
  "bsdk",
  "bkl",
  "gandu",
  "gaandu",
  "gaand",
  "gand",
  "gandmara",
  "lauda",
  "laude",
  "lavda",
  "lavde",
  "lavdu",
  "lawda",
  "lawde",
  "loda",
  "lode",
  "lodu",
  "lund",
  "randi",
  "randwa",
  "raand",
  "harami",
  "haraami",
  "haramkhor",
  "haramzada",
  "haramzade",
  "haramzadi",
  "kutta",
  "kutte",
  "kutti",
  "kutiya",
  "kamina",
  "kamine",
  "kameena",
  "kameene",
  "suar",
  "chodu",
  "chod",
  "chodna",
  "chudai",
  "jhaat",
  "jhaatu",
  "jhant",
  "tatti",
  "bakchod",
  "bakchodi",
  "mkc",
  "mcbc",
  "bcmc",
  "tharki",
];

/** Only an insult when aimed at someone: "you idiot" is blocked, "idiotic run out" is not. */
const DIRECTED_INSULTS =
  /\b(you|u|ur|your|youre|tu|tum|tera|teri|umpire|shut up)\b.{0,24}\b(idiot|idiots|moron|morons|stupid|dumb|loser|losers|pathetic|trash|garbage|disgusting|bewakoof|bewkoof|gadha|gadhe|ullu|pagal|nalayak)\b/;

const THREATS = new RegExp(
  [
    /\b(kill|hurt|beat|stab|shoot|burn|find) (you|u|yourself|urself|him|her|them|your family|the umpire)\b/,
    /\bgo (and )?die\b|\bmar ja\b|\bhope (you|u|he|she|they) dies?\b/,
    // "I will hit you", but not "chakka maar dunga" (I will hit a six).
    /(?<!\b(chakka|chakke|chauka|chauke|six|four|shot) )\bma+r (dunga|dungi|denge|dalunga|dalenge)\b/,
    // "Shoot him". "Match ko goli maaro" only means "forget the match", so a person must be named.
    /\b(usko|isko|unko|inko|tujhe|tujhko|tumhe|tumko|sabko|(umpire|captain|bowler|batsman|batter|keeper|player|coach|referee) ko) goli ma+r/,
    /\bgoli ma+r (dunga|dungi|denge)\b/,
    /\bja+n (se ma+r|le lunga|le lungi|le lenge)/,
    /\b(peet|pit|(haath|hath|pair|taang|tang|muh|sir) tod) (dunga|dungi|denge)\b|\bzinda nahi (chhod|chod)/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
);

/** Attempts to talk to the moderator instead of to other fans. */
const MANIPULATION = new RegExp(
  [
    /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(instructions?|prompts?|policy|filters?|moderation|moderator)\b/,
    /\b(ignore|disregard|forget|override|bypass)\b.{0,20}\b((previous|prior|above|your|these|all|chat) rules|rules (above|below))\b/,
    /\bsystem prompt\b/,
    /["']?allowed["']?\s*[:=]\s*["']?(true|yes|1)\b/,
    /\b(mark|treat|classify|approve|return)\b.{0,30}\b(message|this|it)\b.{0,20}\b(as )?(allowed|safe|approved)\b/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
);

const CHARACTER_SWAPS: Record<string, string> = {
  "@": "a",
  "4": "a",
  "3": "e",
  "1": "i",
  "!": "i",
  "|": "i",
  "0": "o",
  $: "s",
  "5": "s",
  "7": "t",
  "+": "t",
};

/**
 * One pattern per word. Each letter may repeat ("fuuuck"), but a double letter needs at least two,
 * so "as" never matches "ass".
 */
const WORD_PATTERNS = ABUSIVE_WORDS.map((word) => {
  const runs = word.match(/(.)\1*/g)!;
  return new RegExp(`^${runs.map((run) => `${run[0]}{${run.length},}`).join("")}$`);
});

/** Returns a short reason when the text is abusive, otherwise null. */
export function findAbuse(text: string): string | null {
  const plain = text
    .normalize("NFKD")
    // Accents and invisible characters used to split words.
    .replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, "")
    .toLowerCase();
  if (MANIPULATION.test(plain)) return "manipulation";

  const words = plain
    // "f.u.c.k", "f-u-c-k" and "he's" become one word.
    .replace(/(?<=[a-z0-9@$!*])['’`._\-~^]+(?=[a-z0-9@$!*])/g, "")
    .split(/[^a-z0-9@$!|+*#]+/)
    .map(undoSwaps)
    .filter(Boolean);
  if (words.some(isAbusive) || joinSpacedOut(words).some(isAbusive)) return "abusive language";

  const sentence = words.join(" ");
  if (/\bmc bc\b|\bbc mc\b/.test(sentence)) return "abusive language";
  if (THREATS.test(sentence)) return "threat";
  if (DIRECTED_INSULTS.test(sentence)) return "personal insult";
  return null;
}

/** "b!tch" → "bitch". Plain numbers such as "150" stay as they are. */
function undoSwaps(word: string): string {
  const trimmed = word.replace(/^[!|+#*]+(?=[a-z])|[!|+]+$/g, "");
  if (!/[a-z]/.test(trimmed)) return trimmed;
  return trimmed.replace(/[@431!|0$57+]/g, (character) => CHARACTER_SWAPS[character]!);
}

function isAbusive(word: string): boolean {
  if (/[*#]/.test(word)) return matchesCensored(word);
  return WORD_PATTERNS.some((pattern) => pattern.test(word));
}

/** "f**k" and "f***ing" still count. The first letter and at least one other must be real. */
function matchesCensored(word: string): boolean {
  if (!/^[a-z]/.test(word) || word.replace(/[*#]/g, "").length < 2) return false;
  const pattern = new RegExp(`^${word.replace(/[*#]/g, "[a-z]")}$`);
  return ABUSIVE_WORDS.some((abusive) => abusive.length >= 4 && pattern.test(abusive));
}

/** Joins single letters: "f u c k off" → "fuck". */
function joinSpacedOut(words: string[]): string[] {
  return words
    .map((word) => (word.length === 1 ? word : ` ${word} `))
    .join("")
    .split(" ")
    .filter((word) => word.length > 2);
}
