import { chooseLanguage, languageStore, radioLanguage } from "../lib/language";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";
import { openTheatre } from "../lib/theatre";
import { voiceStore } from "../lib/voice";
import { Icon, Speaker } from "./TheatreControls";

const button =
  "inline-flex h-10 items-center gap-1.5 rounded-full bg-night/80 px-3.5 text-sm font-semibold hover:bg-board aria-pressed:bg-ball aria-pressed:text-night";

/** Beside the line about the ball: the same line in the other language. */
export function LanguageButton() {
  const isHindi = useStore(languageStore) === "hi";
  const [next, label, name] = isHindi
    ? (["en", "English", "English"] as const)
    : (["hi", "हिन्दी", "Hindi"] as const);
  return (
    <button
      className="relative ml-auto h-9 shrink-0 rounded-full px-2.5 text-sm font-semibold text-dust ring-1 ring-line ring-inset hover:text-chalk sideways:h-6"
      onClick={() => chooseLanguage(next)}
    >
      <span lang={next}>{label}</span>
      <span className="sr-only">. Show commentary in {name}</span>
    </button>
  );
}

/** Sound and the full screen, in the corner where a video player has them. */
export function GroundControls() {
  const language = useStore(languageStore);
  const isRadioOn = useStore(radioStore);
  const spoken = radioLanguage(language, useStore(voiceStore));
  return (
    <div className="absolute top-3 right-3 grid justify-items-end gap-1.5 lg:right-0">
      <div className="flex gap-1.5">
        {canPlayRadio && (
          <button
            className={`${button} max-lg:w-10 max-lg:justify-center max-lg:px-0`}
            aria-pressed={isRadioOn}
            onClick={isRadioOn ? stopRadio : startRadio}
          >
            <Speaker />
            <span className="max-lg:sr-only">{isRadioOn ? "Listening" : "Listen"}</span>
          </button>
        )}
        <button className={button} onClick={openTheatre}>
          <Icon
            path="M3.500 7.500v-4h4M12.500 3.500h4v4M16.500 12.500v4h-4M7.500 16.500h-4v-4"
            className="size-4"
          />
          Full screen
        </button>
      </div>
      {isRadioOn && spoken !== language && (
        <p role="status" className="rounded-plate bg-night/80 px-2 py-1 text-xs">
          No Hindi voice on this device. Speaking English.
        </p>
      )}
    </div>
  );
}
