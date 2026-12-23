import { CrowdSound } from "./crowdSound";
import { planPlay } from "./ground";
import { pickNextBall } from "./headline";
import { findHindiVoice, languageStore, lineOf, radioLanguage } from "./language";
import { matchFeed } from "./matchFeed";
import { Store } from "./store";
import { canSpeak, voiceStore } from "./voice";

/** Match radio: every line is read out as it arrives, over the sound of the crowd. */
export const radioStore = new Store<boolean>(false);
export const canPlayRadio = canSpeak && "AudioContext" in window;

/** A voice from the network can hang. After this long the radio goes on with the next ball. */
const LONGEST_LINE_MS = 12_000;

let crowd: CrowdSound | undefined;
let stopListening: (() => void) | undefined;
let tooLong: ReturnType<typeof setTimeout> | undefined;
/** The last ball that was heard, and the last one that was read out. */
let heardSeq = 0;
let saidSeq = 0;

/** Browsers allow sound only after a tap, so this must be called from one. */
export function startRadio(): void {
  crowd = new CrowdSound();
  heardSeq = matchFeed.get().feed.balls.at(-1)?.seq ?? 0;
  // Begin with the latest ball, so a tap is answered at once.
  saidSeq = heardSeq - 1;
  const stops = [matchFeed.subscribe(onNews), languageStore.subscribe(sayAgain)];
  stopListening = () => stops.forEach((stop) => stop());
  radioStore.set(true);
  onNews();
}

export function stopRadio(): void {
  radioStore.set(false);
  stopListening?.();
  clearTimeout(tooLong);
  speechSynthesis.cancel();
  crowd?.stop();
}

/** In the new language the latest ball is read out once more, so the change is heard at once. */
function sayAgain(): void {
  saidSeq = heardSeq - 1;
  speechSynthesis.cancel();
  sayNext();
}

function onNews(): void {
  const { feed, status } = matchFeed.get();
  const latest = feed.balls.at(-1);
  if (latest && latest.seq > heardSeq) {
    heardSeq = latest.seq;
    if (status === "live" || status === "delayed") crowd?.play(planPlay(latest));
  }
  sayNext();
}

function sayNext(): void {
  if (!radioStore.get() || speechSynthesis.speaking) return;
  const voices = voiceStore.get();
  const ball = pickNextBall(matchFeed.get().feed.balls, saidSeq);
  const line = ball && lineOf(ball, radioLanguage(languageStore.get(), voices));
  if (!line) return;
  saidSeq = ball.seq;
  const speech = new SpeechSynthesisUtterance(line.text);
  speech.lang = line.language === "hi" ? "hi-IN" : "en-IN";
  if (line.language === "hi") speech.voice = findHindiVoice(voices);
  speech.rate = 1.15;
  speech.onend = speech.onerror = () => {
    clearTimeout(tooLong);
    sayNext();
  };
  clearTimeout(tooLong);
  tooLong = setTimeout(() => speechSynthesis.cancel(), LONGEST_LINE_MS);
  speechSynthesis.speak(speech);
}
