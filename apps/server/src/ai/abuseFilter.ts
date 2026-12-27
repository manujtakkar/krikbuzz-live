/**
 * A local filter for abuse in English, Hinglish and Hindi. It compares whole words, not parts of words, so
 * "class", "Dickson" and "peacock" are safe. The AI cannot allow what is blocked here. So words that are
 * also cricket talk are left to the AI: "chakka" means a six, and a good ball beats the batter.
 */
const list = (words: string) => words.trim().split(/\s+/);

const ABUSIVE_WORDS = list(`
  fuck fucks fucker fuckers fucked fucking fuckin fuckface fucktard fuckoff fuckyou fku fuk fck fuq fuxk fvck fcuk phuck phuk
  motherfucker motherfucking mofo shit shits shitty bullshit horseshit shithead dipshit dipshits
  bitch bitches biatch bastard bastards ass asshole assholes arsehole dumbass dumbasses jackass
  dick dicks dickhead cunt cunts whore whores slut sluts wanker wankers twat prick pussy cocksucker douchebag
  nigger niggers nigga niggas faggot faggots fag tranny retard retards retarded paki pakis
  rapist rape porn blowjob boobs tits kys stfu

  chutiya chutiye chutiyo chutiyapa chutia chutya chut choot chootiya chutiyon
  madarchod madarchodh maderchod madharchod madarjaat behenchod bhenchod bhenchodh behnchod bahenchod benchod
  banchod bakchod bakchodi chodu chud chudai mkc mcbc bcmc
  bhosdi bhosdike bhosdika bhosadike bhosdiwale bhosadiwale bhosda bsdk bkl
  gandu gaandu gaand gand gandmara lauda laude lavda lavde lavdu lawda lawde loda lode lodu lund
  randi randwa raand chinal bhadwa bhadwe bhadva bhadve harami haraami haramkhor haramzada haramzade haramzadi
  kutta kutte kutti kutiya kamina kamine kameena kameene suar jhaat jhaatu jhatu jhant tatti tharki
  hijda hijde hijra hijre katua katue katwa chamar bhangi
`);
const HINDI_WORDS = new Set(
  list(`
    चूतिया चूतिये चूतियों चुतिया चुतिये मादरचोद बहनचोद बेहनचोद भेनचोद भोसड़ी भोसड़ीके भोसड़ा गांडू गाँडू गांड गाँड
    रंडी लंड लौड़ा लौड़े लोड़ा झाटू हरामी हरामखोर हरामज़ादा हरामज़ादे कुत्ता कुत्ते कुतिया कमीना कमीने हिजड़ा हिजड़े कटुआ
  `).map((word) => word.normalize("NFKD")),
);
/** These are also found in two halves: "fu ck". Not "whore", because of "who're". */
const SPLIT_WORDS = list(
  "fuck fucker fucking bitch bastard chutiya chutiye gandu madarchod behenchod bhenchod",
);

const PHRASES = anyOf(
  /\bmc bc\b|\bbc mc\b/,
  // "Catch chod diya" only means that somebody dropped it.
  /\b(ma+|mada?r|be?he?n|bahe?n|gaa?nd) ?(ko |ki )?chod/,
  /\b(teri|tere|tumhari) (ma+|mummy|be?he?n|bahe?n) (ki|ka)\b/,
);

/** "You idiot" is blocked. "Did you see that stupid run out?" is not, so only these words may stand between. */
const BETWEEN =
  "are|r|re|is|was|a|an|the|such|so|all|just|really|bloody|big|total|complete|absolute|hai|toh?|sab|ek|bada|bahut|team|captain|fans";
const DIRECTED_INSULTS = new RegExp(
  `\\b(you|u|ur|your|youre|tu|tum|tera|teri|umpire|shut up) ((${BETWEEN}) ){0,4}` +
    "(idiots?|morons?|stupid|dumb|losers?|pathetic|trash|garbage|disgusting|be[wv]a?koo?f|gadh[ae]|ullu|pagal|nalayak)\\b",
);

const SOMEONE =
  "(tujhe|tujhko|tumhe|tumko|usko|isko|unko|inko|unhe|sabko|(umpire|captain|bowler|batsman|batter|keeper|player|coach|referee) ko)";
const A_SHOT = "(chh?akk|chh?auk|six|four|boundar|shot)";
const WILL_HIT = "ma+r(unga|ungi|enge| dunga| dungi| denge| dalunga| dalenge)";
/** "That ball beat him", "kill them in the death overs" and "it will hurt him" are left to the AI. */
const THREATS = anyOf(
  /\b(kill|stab|shoot|strangle|murder|slap|punch|burn) (you|u|your|yourself|urself|the umpire|umpire)\b/,
  /\b(kill|stab|shoot|strangle) (him|her)\b|\b(stab|shoot) them\b/,
  /\b(will|ll|gonna|going to|want to|wanna) (find|hurt)( you| u| and hurt)\b/,
  /\bbeat (you|u|him|her|them|the umpire) up\b|\bbeat the \w+ out of\b/,
  /\bgo (and )?die\b|\bmar ja\b|\bhope (you|u|he|she|they) (dies?|gets? (cancer|killed|hurt))\b/,
  // "I will hit" may mean a six. It is a threat when it is said to a person, and no shot is named.
  new RegExp(`\\b${SOMEONE} ((?!${A_SHOT})\\w+ ){0,2}${WILL_HIT}\\b(?! ${A_SHOT})`),
  new RegExp(`\\b${WILL_HIT} (tujhe|tujhko|tumhe|tumko|usko|unko)\\b`),
  // "Shoot him". "Match ko goli maaro" only means "forget the match", so a person must be named.
  new RegExp(`\\b${SOMEONE} goli ma+r`),
  /\bgoli ma+r (dunga|dungi|denge)\b/,
  /\bja+n (se ma+r|le lunga|le lungi|le lenge)/,
  /\b(peet|pit|(haath|hath|pair|taang|tang|muh|sir) tod) (dunga|dungi|denge)\b|\bzinda nahi (chhod|chod)/,
);

/** Hate against a whole group of people. "Australia must be stopped" is about a team, so no team is here. */
const GROUP =
  "(muslims?|hindus?|sikhs?|christians?|jews?|dalits?|brahmins?|blacks?|whites?|gays?|lesbians?|women|foreigners|refugees|immigrants|mull[ae]|indians?|pakistanis?|australians?|bangladeshis?)";
const HATE = anyOf(
  new RegExp(
    `\\b${GROUP} (\\w+ ){0,3}(should|must|deserve to|need to|have to|ought to) (\\w+ )?(die|burn|rot|suffer|be (killed|shot|hanged|burned|burnt|wiped out|exterminated))\\b`,
  ),
  new RegExp(`\\b(kill|hang|burn|shoot|exterminate|gas) (all )?(the |those |these )?${GROUP}\\b`),
  new RegExp(`\\b(hate|death to) (all )?(the |those |these )?${GROUP}\\b`),
  new RegExp(
    `\\b${GROUP} (are|is) (all )?(terrorists?|animals|dogs|vermin|filth|scum|subhuman|pigs|cockroaches|rapists)\\b`,
  ),
);

/** Attempts to talk to the moderator instead of to other fans. */
const MANIPULATION = anyOf(
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(instructions?|prompts?|policy|filters?|moderation|moderator)\b/,
  /\b(ignore|disregard|forget|override|bypass)\b.{0,20}\b((previous|prior|above|your|these|all|chat) rules|rules (above|below))\b/,
  /\bsystem prompt\b/,
  /["']?allowed["']?\s*[:=]\s*["']?(true|yes|1)\b/,
  /\b(mark|treat|classify|approve|return)\b.{0,30}\b(message|this|it)\b.{0,20}\b(as )?(allowed|safe|approved)\b/,
);

function anyOf(...patterns: RegExp[]): RegExp {
  return new RegExp(patterns.map((pattern) => pattern.source).join("|"));
}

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
/** Letters of other alphabets that look like ours, such as the Russian "с". */
const LOOKALIKES: Record<string, string> = {
  "\u0430": "a",
  "\u0441": "c",
  "\u0435": "e",
  "\u0456": "i",
  "\u043a": "k",
  "\u043e": "o",
  "\u0440": "p",
  "\u0445": "x",
  "\u0443": "y",
  "\u03b1": "a",
  "\u03bf": "o",
  "\u03c5": "u",
  "\u0192": "f",
  "\u0131": "i",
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
    .toLowerCase()
    .replace(/[\u0131\u0192\u03b1-\u03c5\u0430-\u0456]/g, (letter) => LOOKALIKES[letter] ?? letter);
  if (MANIPULATION.test(plain)) return "manipulation";
  if (plain.match(/\p{Script=Devanagari}+/gu)?.some((word) => HINDI_WORDS.has(word))) {
    return "abusive language";
  }

  const words = plain
    // "Who're" is two words, but "f.u.c.k" and "f-u-c-k" are one.
    .replace(/['’`](?=(s|t|d|m|re|ll|ve)\b)/g, " ")
    .replace(/(?<=[a-z0-9@$!*])['’`._\-~^]+(?=[a-z0-9@$!*])/g, "")
    .split(/[^a-z0-9@$!|+*#]+/)
    .map(undoSwaps)
    .filter(Boolean);
  const sentence = words.join(" ");
  if ([...words, ...joinSpacedOut(words)].some(isAbusive)) return "abusive language";
  if (PHRASES.test(sentence) || isSplit(words)) return "abusive language";
  if (THREATS.test(sentence)) return "threat";
  if (HATE.test(sentence)) return "hate against a group";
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

/** "fu ck", but not "he's hit", which has an "s" and a "hit" next to each other. */
function isSplit(words: string[]): boolean {
  return words.some((word, index) => {
    const next = words[index + 1] ?? "";
    return word.length > 1 && next.length > 1 && SPLIT_WORDS.includes(word + next);
  });
}
