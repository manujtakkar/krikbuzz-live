import { chooseLanguage, languageStore, radioLanguage } from "../lib/language";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";
import { voiceStore } from "../lib/voice";

const button =
  "inline-flex h-9 items-center gap-1.5 rounded-plate bg-night/80 px-2.5 text-sm font-medium hover:bg-night aria-pressed:bg-lamp aria-pressed:text-night";
const LANGUAGES = [
  { id: "en", label: "EN", name: "English" },
  { id: "hi", label: "हिन्दी", name: "Hindi" },
] as const;

/** Language and sound, in the corner where a video player has them. */
export function GroundControls() {
  const language = useStore(languageStore);
  const isRadioOn = useStore(radioStore);
  const spoken = radioLanguage(language, useStore(voiceStore));
  return (
    <div className="absolute top-2 right-2 grid justify-items-end gap-1.5">
      <div className="flex gap-1.5">
        <div role="group" aria-label="Language of the commentary" className="flex">
          {LANGUAGES.map(({ id, label, name }) => (
            <button
              key={id}
              className={`${button} first:rounded-r-none last:rounded-l-none aria-pressed:bg-chalk`}
              aria-pressed={id === language}
              onClick={() => chooseLanguage(id)}
            >
              <span lang={id}>{label}</span>
              <span className="sr-only">. Show commentary in {name}</span>
            </button>
          ))}
        </div>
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
      {isRadioOn && spoken !== language && (
        <p role="status" className="rounded-plate bg-night/80 px-2 py-1 text-xs">
          No Hindi voice on this device. Speaking English.
        </p>
      )}
    </div>
  );
}
