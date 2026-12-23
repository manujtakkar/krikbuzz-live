import { CAMERAS, cameraStore, canDraw3d, chooseCamera } from "../lib/camera";
import { chooseLanguage, languageStore, radioLanguage } from "../lib/language";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";
import { voiceStore } from "../lib/voice";

const button =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-night px-3 text-sm font-semibold hover:bg-board aria-pressed:bg-ball aria-pressed:text-night";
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
    <div className="absolute top-2 right-2 grid justify-items-end gap-1.5 lg:right-0">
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

/** From where to watch. Devices that cannot draw the stadium in 3D do not offer it. */
export function CameraButtons({ isShown }: { isShown: boolean }) {
  const camera = useStore(cameraStore);
  if (!useStore(canDraw3d) || !isShown) return null;
  const next = CAMERAS[(CAMERAS.findIndex(({ id }) => id === camera) + 1) % CAMERAS.length]!;
  return (
    <>
      {/* One button on small screens, where four would cover the pitch. */}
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
        className="absolute top-2 left-28 hidden rounded-full bg-night p-0.5 lg:flex"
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
