import { CrowdSound } from "./crowdSound";
import { planPlay } from "./ground";
import { pickNextBall } from "./headline";
import { languageStore, lineOf } from "./language";
import { matchFeed } from "./matchFeed";
import { Store } from "./store";
import { canSpeak } from "./voice";

/** Match radio: every line is read out as it arrives, over the sound of the crowd. */
export const radioStore = new Store<boolean>(false);
export const canPlayRadio = canSpeak && "AudioContext" in window;

let crowd: CrowdSound | undefined;
let stopListening: (() => void) | undefined;
/** The last ball that was heard, and the last one that was read out. */
let heardSeq = 0;
let saidSeq = 0;

/** Browsers allow sound only after a tap, so this must be called from one. */
export function startRadio(): void {
  crowd = new CrowdSound();
  heardSeq = matchFeed.get().feed.balls.at(-1)?.seq ?? 0;
  // Begin with the latest ball, so a tap is answered at once.
  saidSeq = heardSeq - 1;
  stopListening = matchFeed.subscribe(onNews);
  radioStore.set(true);
  onNews();
}

export function stopRadio(): void {
  stopListening?.();
  speechSynthesis.cancel();
  crowd?.stop();
  radioStore.set(false);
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
  const wanted = languageStore.get();
  const language = wanted === "hi" && !hasHindiVoice() ? "en" : wanted;
  const ball = pickNextBall(matchFeed.get().feed.balls, saidSeq);
  const line = ball && lineOf(ball, language);
  if (!line) return;
  saidSeq = ball.seq;
  const speech = new SpeechSynthesisUtterance(line.text);
  speech.lang = line.language === "hi" ? "hi-IN" : "en-IN";
  speech.rate = 1.15;
  speech.onend = sayNext;
  speechSynthesis.speak(speech);
}

const hasHindiVoice = () => speechSynthesis.getVoices().some((voice) => voice.lang.startsWith("hi"));
