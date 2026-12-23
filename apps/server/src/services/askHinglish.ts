/**
 * Many fans write Hindi in English letters. These are the words they use about cricket, with the English
 * ones that the rules in `askRouter` know. A question with any other Hindi word goes to the model.
 */
const MEANINGS: [english: string, hinglish: string][] = [
  // Phrases stand above single words: "ke liye" is "for", but "liye" alone is "taken".
  ["to win", "jee?tne ke liye"],
  ["for", "ke liye"],
  ["will win", "jee?te(ga|gi|nge)|jee?t (jay|pay)e(ga|gi|nge)"],
  ["can win", "jee?t sakt[aei]"],
  ["winning", "jee?t rah[aei]"],
  ["won", "jee?t (gaya|gayi|gaye)|jee?t[aei]"],
  ["most expensive", "sabse (mehng|mahang)[aei]"],
  ["most", "sabse [zj]y?ada"],
  ["fewest", "sabse kam"],
  ["best", "sabse (ach?ch?h?[aei]|badhiya)"],
  ["biggest", "sabse bad[aei]"],
  ["1st", "(sabse )?p[ea]hl[aei]"],
  ["last", "aa?kh?i?ri|pich?h?l[aei]"],
  ["which", "kaun ?s[aei]"],
  ["who", "kaun|kis(ne|k[aeio])"],
  ["how many", "kitn[aei]"],
  ["what", "kya"],
  ["when", "kab"],
  ["where", "kahan?|kidhar"],
  ["how", "kais[aei]"],
  ["why", "kyu?n?|kyon"],
  ["is", "hain?"],
  ["needed", "cha+h?iye|chahie"],
  ["left", "bach[aei]|baa?ki"],
  ["scored", "ban(ay)?[aei]"],
  ["hit", "maa?r[aei]|lag(ay)?[aei]"],
  ["taken", "liy[ae]"],
  ["given", "diy[ae]"],
  ["fell", "gir[aei]"],
  ["sixes", "ch?hakk?e"],
  ["six", "ch?hakk?a"],
  ["fours", "cho?a?u?ke"],
  ["four", "cho?a?u?ka"],
  ["now", "abhi"],
  ["yesterday", "kal"],
  ["weather", "mausam"],
  ["forget", "bh(oo|u)l"],
];
const RULES = MEANINGS.map(
  ([english, hinglish]) => [new RegExp(`\\b(${hinglish})\\b`, "g"), english] as const,
);

/** "zaveri ne kitne chakke maare" becomes "zaveri ne how many sixes hit". */
export function fromHinglish(text: string): string {
  return RULES.reduce((result, [pattern, english]) => result.replace(pattern, english), text);
}
