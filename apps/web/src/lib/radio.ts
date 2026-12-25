import { CrowdSound } from "./crowdSound";
import { MATCH } from "./currentMatch";
import { HIT_AT, planPlay } from "./ground";
import { callOf, pickNextBall } from "./headline";
import { findEnglishVoice, findHindiVoice, languageStore, lineOf, radioLanguage } from "./language";
import { matchFeed } from "./matchFeed";
import { withPath } from "./path";
import { Store } from "./store";
import { canSpeak, voiceStore } from "./voice";

/** Match radio: every line is read out as it arrives, over the sound of the crowd. */
export const radioStore = new Store<boolean>(false);
export const canPlayRadio = canSpeak && "AudioContext" in window;

/** A voice from the network can hang. After this long the radio goes on with the next ball. */
const LONGEST_LINE_MS = 9_000;

let crowd: CrowdSound | undefined;
let stopListening: (() => void) | undefined;
let tooLong: ReturnType<typeof setTimeout> | undefined;
/** The last ball that was heard, and the last one that was read out. */
let heardSeq = 0;
let saidSeq = 0;
/** Balls up to this one have been hit on the ground too, so the voice may tell how they ended. */
let readySeq = 0;
let timers = new Set<ReturnType<typeof setTimeout>>();
/** Chrome forgets a line that nothing points to, and then never says that it has ended. */
let speaking: SpeechSynthesisUtterance | null = null;

/** Browsers allow sound only after a tap, so this must be called from one. */
export function startRadio(): void {
  crowd = new CrowdSound();
  heardSeq = matchFeed.get().feed.balls.at(-1)?.seq ?? 0;
  // Begin with the latest ball, so a tap is answered at once.
  saidSeq = heardSeq - 1;
  readySeq = heardSeq;
  const stops = [matchFeed.subscribe(onNews), languageStore.subscribe(sayAgain)];
  stopListening = () => stops.forEach((stop) => stop());
  radioStore.set(true);
  onNews();
}

export function stopRadio(): void {
  radioStore.set(false);
  stopListening?.();
  clearTimeout(tooLong);
  timers.forEach(clearTimeout);
  timers = new Set();
  speaking = null;
  speechSynthesis.cancel();
  crowd?.stop();
}

/** In the new language the latest ball is read out once more, so the change is heard at once. */
function sayAgain(): void {
  saidSeq = heardSeq - 1;
  readySeq = heardSeq;
  speaking = null;
  speechSynthesis.cancel();
  sayNext();
}

function onNews(): void {
  const { feed, status } = matchFeed.get();
  const latest = feed.balls.at(-1);
  if (latest && latest.seq > heardSeq) {
    heardSeq = latest.seq;
    const play = planPlay(withPath(latest));
    if (status === "live" || status === "delayed") crowd?.play(play);
    // Not before the bat has met the ball, or the voice would give the result away.
    const { seq } = latest;
    const timer = setTimeout(
      () => {
        timers.delete(timer);
        readySeq = Math.max(readySeq, seq);
        sayNext();
      },
      play.moment ? play.endsAt - 250 : HIT_AT + 150,
    );
    timers.add(timer);
  }
  sayNext();
}

function sayNext(): void {
  if (!radioStore.get() || speaking) return;
  const voices = voiceStore.get();
  const ready = matchFeed.get().feed.balls.filter((ball) => ball.seq <= readySeq);
  const ball = pickNextBall(ready, saidSeq);
  const line = ball && lineOf(ball, radioLanguage(languageStore.get(), voices));
  if (!line) return;
  saidSeq = ball.seq;
  const speech = new SpeechSynthesisUtterance(callOf(ball, line, !MATCH.record));
  speech.lang = line.language === "hi" ? "hi-IN" : "en-IN";
  const voice = line.language === "hi" ? findHindiVoice(voices) : findEnglishVoice(voices);
  if (voice) speech.voice = voice;
  speech.rate = 1.1;
  // A line that was cut off ends too, but by then another one may be speaking.
  const end = () => {
    if (speaking !== speech) return;
    clearTimeout(tooLong);
    speaking = null;
    crowd?.duck(false);
    sayNext();
  };
  speech.onend = speech.onerror = end;
  speaking = speech;
  crowd?.duck(true);
  clearTimeout(tooLong);
  tooLong = setTimeout(() => {
    speechSynthesis.cancel();
    end();
  }, LONGEST_LINE_MS);
  speechSynthesis.speak(speech);
}
