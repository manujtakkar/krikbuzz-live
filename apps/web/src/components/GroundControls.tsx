import { CAMERAS, cameraStore, canDraw3d, chooseCamera } from "../lib/camera";
import { chooseLanguage, languageStore, radioLanguage } from "../lib/language";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";
import { openTheatre } from "../lib/theatre";
import { voiceStore } from "../lib/voice";
import { Icon, Speaker } from "./TheatreControls";

const button =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-night/90 px-3 text-sm font-semibold hover:bg-board aria-pressed:bg-ball aria-pressed:text-night";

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
    <div className="absolute top-2 right-2 grid justify-items-end gap-1.5 lg:right-0">
      <div className="flex gap-1.5">
        {canPlayRadio && (
          <button
            className={`${button} max-lg:w-9 max-lg:justify-center max-lg:px-0`}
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

/** From where to watch. Devices that cannot draw the stadium in 3D do not offer it. */
export function CameraButtons({ isShown }: { isShown: boolean }) {
  const camera = useStore(cameraStore);
  if (!useStore(canDraw3d) || !isShown) return null;
  const next = CAMERAS[(CAMERAS.findIndex(({ id }) => id === camera) + 1) % CAMERAS.length]!;
  return (
    <>
      {/* One button on small screens, where six would cover the pitch. */}
      <button
        className={`${button} absolute bottom-2 left-2 lg:hidden`}
        onClick={() => chooseCamera(next.id)}
      >
        <svg viewBox="0 0 20 20" className="size-4" fill="currentColor" aria-hidden="true">
          <path d="M2.500 6h9.500v8H2.500zM13 9l4.500-2.500v7L13 11z" />
        </svg>
        {CAMERAS.find(({ id }) => id === camera)!.name}
        <span className="sr-only"> camera. Change to {next.name}</span>
      </button>
      <div
        role="group"
        aria-label="Camera"
        className="absolute right-0 bottom-3 hidden rounded-full bg-night/85 p-0.5 lg:flex"
      >
        {CAMERAS.map(({ id, name }) => (
          <button
            key={id}
            aria-pressed={id === camera}
            onClick={() => chooseCamera(id)}
            className="h-8 rounded-full px-2.5 text-sm font-semibold text-dust hover:text-chalk aria-pressed:bg-chalk aria-pressed:text-night"
          >
            {name}
            <span className="sr-only"> camera</span>
          </button>
        ))}
      </div>
    </>
  );
}
