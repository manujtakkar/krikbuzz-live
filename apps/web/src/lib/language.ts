import type { BallMessage, CommentarySource } from "@krikbuzz/shared";
import { Store } from "./store";

export type Language = "en" | "hi";
const STORAGE_KEY = "krikbuzz.language";

function readSaved(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

/** The language of the commentary, remembered on this device. */
export const languageStore = new Store<Language>(readSaved());

export function chooseLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Private browsing can block storage. The choice then lasts until the page closes.
  }
  languageStore.set(language);
}

export interface Line {
  text: string;
  source: CommentarySource | null;
  language: Language;
}

/** The commentary for a ball. Balls from before Hindi was added have only English. */
export function lineOf(ball: BallMessage, language: Language): Line | null {
  if (language === "hi" && ball.commentaryHi) {
    return { text: ball.commentaryHi, source: ball.commentaryHiSource, language };
  }
  return ball.commentary ? { text: ball.commentary, source: ball.commentarySource, language: "en" } : null;
}
