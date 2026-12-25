import { useEffect, useRef, useState } from "react";
import { suggestQuestions } from "@krikbuzz/shared";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import type { FeedView } from "../lib/matchFeed";
import { requireLogin } from "../lib/session";
import { Store, useStore } from "../lib/store";
import { canListen, canSpeak, listen, speak, stopSpeaking } from "../lib/voice";

interface Answer {
  id: number;
  question: string;
  answer: string;
  grounded: boolean;
}

const ABOUT_REAL_CRICKET = [
  "How many runs has Kohli made in the IPL?",
  "India vs Pakistan in T20Is",
  "Who has the most IPL wickets?",
];

/** Newest first. Kept outside the tab, so the answers are still there after a look at another one. */
const answers = new Store<Answer[]>([]);

export function AskTab({ view }: { view: FeedView }) {
  const isOffline = view.status === "offline";
  const state = view.feed.snapshot?.state;
  const given = useStore(answers);
  const [question, setQuestion] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const newest = useRef<HTMLElement>(null);
  const error = useRequestError();

  useEffect(
    () => () => {
      stopListening.current?.();
      stopSpeaking();
    },
    [],
  );

  async function ask(text: string) {
    if (!text.trim() || !requireLogin("Ask about this match, or about real cricket.")) return;
    setIsBusy(true);
    error.clear();
    try {
      const { answer, grounded } = await api.ask(text);
      answers.update((list) => [{ id: Date.now(), question: text, answer, grounded }, ...list].slice(0, 20));
      setQuestion("");
      // On a phone held sideways, the answer can be below the edge of the screen.
      requestAnimationFrame(() => newest.current?.scrollIntoView({ block: "nearest" }));
      if (readAloud) speak(answer);
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  function toggleListening() {
    if (isListening) {
      stopListening.current?.();
      return;
    }
    error.clear();
    setIsListening(true);
    stopListening.current = listen({
      onText: (text) => {
        setQuestion(text);
        void ask(text);
      },
      onError: (message) => error.show(new Error(message)),
      onEnd: () => setIsListening(false),
    });
  }

  const isBlocked = isBusy || isOffline || error.isWaiting;
  return (
    <div className="grid gap-4">
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question);
        }}
      >
        <h2 className="text-2xl">Ask about cricket</h2>
        <p className="text-dust">
          This match, or real players and teams. Every number is counted, not guessed.
        </p>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Your question</span>
            <input
              className="field"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={300}
              placeholder={isOffline ? "You are offline" : isListening ? "Listening…" : "Who is batting?"}
              disabled={isOffline}
              autoComplete="off"
              enterKeyHint="send"
            />
          </label>
          {canListen && (
            <button
              type="button"
              aria-pressed={isListening}
              className="btn btn-quiet aria-pressed:bg-cherry"
              disabled={isBlocked && !isListening}
              onClick={toggleListening}
            >
              {isListening ? "Stop" : "Speak"}
            </button>
          )}
          <button className="btn" disabled={isBlocked || !question.trim()}>
            Ask
          </button>
        </div>
        {canSpeak && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-lamp"
              checked={readAloud}
              onChange={(event) => {
                setReadAloud(event.target.checked);
                if (!event.target.checked) stopSpeaking();
              }}
            />
            Read answers aloud
          </label>
        )}
        <FormError message={error.text} />
      </form>

      {/* One row that slides sideways on phones, so that a tap here and its answer below fit on one screen. */}
      <ul
        aria-label="Suggested questions"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0"
      >
        {(state && !isOffline
          ? [
              ...suggestQuestions(state).slice(0, 3),
              ...ABOUT_REAL_CRICKET,
              ...suggestQuestions(state).slice(3),
            ]
          : []
        ).map((suggestion) => (
          <li key={suggestion} className="shrink-0">
            <button
              className="min-h-11 rounded-2xl bg-pitch px-3 text-left text-sm ring-1 ring-line ring-inset hover:bg-board disabled:text-dust"
              disabled={isBlocked}
              onClick={() => void ask(suggestion)}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>

      <section aria-label="Answers" aria-live="polite" aria-busy={isBusy}>
        {isBusy && <p className="py-2 text-dust">Counting…</p>}
        {given.map((each, i) => (
          <article key={each.id} ref={i === 0 ? newest : null} className="border-t border-line/60 py-3">
            <h3 className="font-sans text-sm font-medium text-dust">{each.question}</h3>
            <p className={each.grounded ? "text-lg leading-snug" : "leading-snug"}>{each.answer}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
