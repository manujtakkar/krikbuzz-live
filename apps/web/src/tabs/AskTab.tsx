import { useEffect, useRef, useState } from "react";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { requireLogin } from "../lib/session";
import { canListen, canSpeak, listen, speak, stopSpeaking } from "../lib/voice";

const SUGGESTIONS = [
  "What's the score?",
  "Who is the top scorer?",
  "How many runs are needed?",
  "What happened in the last 6 balls?",
  "Tell me about the last wicket",
  "How do the innings compare?",
];

interface Answer {
  id: number;
  question: string;
  answer: string;
  grounded: boolean;
}

export function AskTab({ isOffline }: { isOffline: boolean }) {
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const error = useRequestError();

  useEffect(
    () => () => {
      stopListening.current?.();
      stopSpeaking();
    },
    [],
  );

  async function ask(text: string) {
    if (!text.trim() || !requireLogin("Ask anything about this match.")) return;
    setIsBusy(true);
    error.clear();
    try {
      const { answer, grounded } = await api.ask(text);
      setAnswers((list) => [{ id: Date.now(), question: text, answer, grounded }, ...list].slice(0, 20));
      setQuestion("");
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
        <h2 className="text-2xl">Ask about this match</h2>
        <p className="text-dust">Answers come from the live scorecard, not from guesswork.</p>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Your question</span>
            <input
              className="field"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={300}
              placeholder={
                isOffline ? "You are offline" : isListening ? "Listening…" : "Who has the most wickets?"
              }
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

      <section aria-label="Answers" aria-live="polite" aria-busy={isBusy}>
        {isBusy && <p className="py-2 text-dust">Checking the scorecard…</p>}
        {answers.map((each) => (
          <article key={each.id} className="border-t border-line/60 py-3">
            <h3 className="font-sans text-sm font-medium text-dust">{each.question}</h3>
            <p className={each.grounded ? "text-lg leading-snug" : "leading-snug"}>{each.answer}</p>
          </article>
        ))}
      </section>

      <ul aria-label="Suggested questions" className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <li key={suggestion}>
            <button
              className="min-h-11 rounded-md bg-pitch px-3 text-left text-sm ring-1 ring-line hover:bg-board disabled:text-dust"
              disabled={isBlocked}
              onClick={() => void ask(suggestion)}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
