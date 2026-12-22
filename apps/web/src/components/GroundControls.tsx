import { chooseLanguage, languageStore } from "../lib/language";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";

const button =
  "inline-flex h-9 items-center gap-1.5 rounded-plate bg-night/80 px-2.5 text-sm font-medium hover:bg-night aria-pressed:bg-lamp aria-pressed:text-night";

/** Language and sound, in the corner where a video player has them. */
export function GroundControls() {
  const language = useStore(languageStore);
  const isRadioOn = useStore(radioStore);
  const next = language === "en" ? "hi" : "en";
  return (
    <div className="absolute top-2 right-2 flex gap-1.5">
      <button
        className={button}
        aria-label={next === "hi" ? "Show commentary in Hindi" : "Show commentary in English"}
        onClick={() => chooseLanguage(next)}
      >
        <span lang={next} aria-hidden="true">
          {next === "hi" ? "हिन्दी" : "English"}
        </span>
      </button>
      {canPlayRadio && (
        <button className={button} aria-pressed={isRadioOn} onClick={isRadioOn ? stopRadio : startRadio}>
          <svg
            viewBox="0 0 20 20"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M3 8v4h3l4 3.5v-11L6 8z" fill="currentColor" strokeLinejoin="round" />
            <path d="M13 7.2a4 4 0 0 1 0 5.6M15.4 5a7 7 0 0 1 0 10" strokeLinecap="round" />
          </svg>
          {isRadioOn ? "Listening" : "Listen"}
        </button>
      )}
    </div>
  );
}
