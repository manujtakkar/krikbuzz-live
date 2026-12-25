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

type Voice = Pick<SpeechSynthesisVoice, "lang" | "localService">;

/** A voice on the device itself comes first, because it needs no network. */
export function findHindiVoice<V extends Voice>(voices: V[]): V | null {
  const hindi = voices.filter((voice) => voice.lang.startsWith("hi"));
  return hindi.find((voice) => voice.localService) ?? hindi[0] ?? null;
}

/** The same English voice for every line. Without a choice, some browsers change it between two lines. */
export function findEnglishVoice<V extends Voice>(voices: V[]): V | null {
  const inOrder = ["en-IN", "en-GB", "en"].flatMap((lang) =>
    voices.filter((voice) => voice.lang.replace("_", "-").startsWith(lang)),
  );
  return inOrder.find((voice) => voice.localService) ?? inOrder[0] ?? null;
}

/** The language the radio can speak. An empty list only means that the browser has not listed its voices yet. */
export function radioLanguage(wanted: Language, voices: Voice[]): Language {
  return wanted === "hi" && voices.length > 0 && !findHindiVoice(voices) ? "en" : wanted;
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
