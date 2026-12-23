import { shortNameOf } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";

/**
 * The check that every AI line must pass before a fan sees it.
 *
 * A list of forbidden words always has holes, so this works the other way round: a line may use only
 * words that are known to be harmless, words for things that did happen on this ball, and this ball's
 * own names and numbers. Everything else is refused, including words nobody thought of.
 */

/** Words or phrases that are true only on some balls, such as "caught". */
export type Condition = [words: string, isTrue: (facts: BallFacts) => boolean];

/** Everything one language may say. */
export interface Vocabulary {
  /** Gives each word one spelling, so that the lists below need only one. */
  normalise(text: string): string;
  /** A player's name as this language writes it. */
  nameOf(name: string): string;
  /** Words that claim nothing about the match, on any ball. */
  safe: ReadonlySet<string>;
  numbers: Readonly<Record<string, number>>;
  /** Checked in this order, so "run out" has to come before "out". */
  conditions: [pattern: RegExp, isTrue: (facts: BallFacts) => boolean][];
  /** Ways to credit the wrong player, such as a bowler who hits a four. */
  mixUps(players: Players): [words: string, problem: string][];
}

/** Short names, spelled as in the normalised text. */
export interface Players {
  batter: string;
  bowler: string;
  out: string | null;
  fielder: string | null;
}

/** Letters and marks of any script. The usual \b does not know Devanagari. */
const LETTER = "[\\p{L}\\p{M}]";

/** Turns "caught|catch" into a pattern that finds those as whole words only. */
const wholeWords = (words: string) => new RegExp(`(?<!${LETTER})(?:${words})(?!${LETTER})`, "gu");
export const toPatterns = (conditions: Condition[]): Vocabulary["conditions"] =>
  conditions.map(([words, isTrue]) => [wholeWords(words), isTrue]);

/** Returns why a line about one ball is refused, or null when everything in it is known to be true. */
export function checkLine(vocabulary: Vocabulary, line: string, facts: BallFacts): string | null {
  const { batter, bowler, wicket, runs, batRuns } = facts;
  const spell = (name: string) => vocabulary.normalise(vocabulary.nameOf(name));
  let text = vocabulary.normalise(line);

  const players: Players = {
    batter: spell(shortNameOf(batter)),
    bowler: spell(shortNameOf(bowler)),
    out: wicket && spell(shortNameOf(wicket.playerOut)),
    fielder: wicket?.fielder ? spell(shortNameOf(wicket.fielder)) : null,
  };
  for (const [words, problem] of vocabulary.mixUps(players)) {
    if (wholeWords(words).test(text)) return problem;
  }

  for (const [pattern, isTrue] of vocabulary.conditions) {
    const [found] = text.match(pattern) ?? [];
    if (!found) continue;
    if (!isTrue(facts)) return `"${found}" is not true of this ball`;
    text = text.replace(pattern, " ");
  }

  const present = [batter, bowler, wicket?.playerOut, wicket?.fielder].filter((name) => name != null);
  const names = new Set(present.flatMap((name) => spell(name).split(" ")));
  return findUnknown(text, {
    isKnown: (word) => vocabulary.safe.has(word) || names.has(word),
    numbers: new Set([runs, batRuns, runs - batRuns]),
    numberWords: vocabulary.numbers,
  });
}

/** Finds the first word, number or symbol that is not allowed. The text must be normalised. */
export function findUnknown(
  text: string,
  allowed: {
    isKnown(word: string): boolean;
    numbers: ReadonlySet<number>;
    numberWords: Vocabulary["numbers"];
  },
): string | null {
  const [symbol] = /[^\p{L}\p{M}\p{N}\s.,!?;:'"“”()।–—-]/u.exec(text) ?? [];
  if (symbol) return `"${symbol}" is not allowed`;
  for (const [token] of text.matchAll(/\d+(?:\.\d+)?|[\p{L}\p{M}\p{N}]+(?:'[a-z]+)?/gu)) {
    const value = /^\d/.test(token) ? Number(token) : allowed.numberWords[token];
    if (value !== undefined) {
      if (!allowed.numbers.has(value)) return `the number "${token}" is not in the facts`;
    } else if (!allowed.isKnown(token) && !allowed.isKnown(token.replace(/'s$/, ""))) {
      return `"${token}" is not in the facts, and not a word we know to be safe`;
    }
  }
  return null;
}
