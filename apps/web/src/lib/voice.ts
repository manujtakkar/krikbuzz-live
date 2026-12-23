import { Store } from "./store";

/** Browser speech, typed only as far as we use it. It is not in TypeScript's DOM types. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: { 0: { transcript: string } }[] }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionClass = new () => Recognition;

const speechWindow = window as unknown as {
  SpeechRecognition?: RecognitionClass;
  webkitSpeechRecognition?: RecognitionClass;
};
const RecognitionImpl = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

export const canListen = RecognitionImpl !== undefined;
export const canSpeak = "speechSynthesis" in window;

/** The voices of this device. The list is empty at first, because browsers look for them in the background. */
export const voiceStore = new Store<SpeechSynthesisVoice[]>([]);
if (canSpeak) {
  const load = () => voiceStore.set(speechSynthesis.getVoices());
  speechSynthesis.onvoiceschanged = load;
  load();
}

const PROBLEMS: Record<string, string> = {
  "no-speech": "That was not heard clearly. Try again, or type your question.",
  "not-allowed": "The microphone is blocked. Allow it in your browser settings, or type your question.",
  // Some iPhones say this in an app on the Home Screen, and all do when Dictation is turned off.
  "service-not-allowed": "Speech does not work here. Open the page in your browser, or type your question.",
};

/** Listens for one question. Returns a function that stops listening. */
export function listen(handlers: {
  onText(text: string): void;
  onError(message: string): void;
  onEnd(): void;
}): () => void {
  const recognition = new RecognitionImpl!();
  recognition.lang = "en-IN";
  recognition.interimResults = false;
  recognition.onresult = (event) => handlers.onText(event.results[0]![0].transcript);
  recognition.onerror = ({ error }) => {
    if (error !== "aborted") handlers.onError(PROBLEMS[error] ?? PROBLEMS["no-speech"]!);
  };
  recognition.onend = handlers.onEnd;
  recognition.start();
  return () => recognition.stop();
}

export function speak(text: string): void {
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "en-IN";
  speechSynthesis.speak(speech);
}

export function stopSpeaking(): void {
  if (canSpeak) speechSynthesis.cancel();
}
