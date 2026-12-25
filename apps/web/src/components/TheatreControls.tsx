import { useEffect, useRef, useState } from "react";
import {
  chaseEquation,
  currentInnings,
  formatOvers,
  getPlayer,
  getTeam,
  type StateMessage,
} from "@krikbuzz/shared";
import { teamColor } from "../lib/match";
import { canPlayRadio, radioStore, startRadio, stopRadio } from "../lib/radio";
import { useStore } from "../lib/store";
import {
  chooseTheatreCamera,
  chooseTheatreMode,
  closeTheatre,
  hasSensor,
  type Theatre,
  type TheatreCamera,
  type TheatreMode,
} from "../lib/theatre";
import { BallChip } from "./BallChip";
import { ReactionButtons } from "./Reactions";

const MODES: { id: TheatreMode; name: string; about: string }[] = [
  { id: "3d", name: "3D", about: "3D stadium" },
  { id: "9d", name: "9D", about: "look around, with crowd sound and vibration" },
  { id: "vr", name: "VR", about: "for a headset that holds a phone" },
];
const CAMERAS: { id: TheatreCamera; name: string; isSeat: boolean }[] = [
  { id: "tv", name: "TV", isSeat: true },
  { id: "bowler", name: "Bowler", isSeat: true },
  { id: "batter", name: "Batter", isSeat: true },
  { id: "drone", name: "Drone", isSeat: false },
  { id: "auto", name: "Auto", isSeat: false },
  { id: "free", name: "Free", isSeat: false },
];
const HIDE_AFTER_MS = 4_500;
const PILL = "rounded-full bg-night/85 text-sm font-semibold";
const CHOICE =
  "h-9 rounded-full px-3 text-dust hover:text-chalk aria-pressed:bg-chalk aria-pressed:text-night max-[700px]:px-2";

/** What lies over the full-screen stadium. The buttons go away after a while, and the score stays. */
export function TheatreControls(props: {
  theatre: Theatre;
  /** False for a device that shows the drawn ground. It has one view only. */
  is3d: boolean;
  isLive: boolean;
  snapshot: StateMessage | null;
  caption: React.ReactNode;
}) {
  const { theatre, is3d, isLive, snapshot, caption } = props;
  const { mode, camera } = theatre;
  const [isShown, setIsShown] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  const isRadioOn = useStore(radioStore);
  const canTilt = useStore(hasSensor);

  useEffect(() => leave.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const hideLater = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setIsShown(false), HIDE_AFTER_MS);
    };
    const show = () => {
      setIsShown(true);
      hideLater();
    };
    hideLater();
    // The ground under the buttons takes the same tap, so this listens to the whole full screen.
    const stage = box.current!.parentElement!;
    stage.addEventListener("pointerdown", show);
    stage.addEventListener("focusin", show);
    return () => {
      clearTimeout(timer);
      stage.removeEventListener("pointerdown", show);
      stage.removeEventListener("focusin", show);
    };
  }, []);

  /** The page behind is out of sight, so the Tab key stays here. */
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "Tab") return;
    const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    const [first, last] = [all[0], all.at(-1)];
    const goes = event.shiftKey ? first : last;
    if (document.activeElement !== goes) return;
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }

  const isVr = mode === "vr";
  const cameras = mode === "3d" ? CAMERAS : CAMERAS.filter(({ isSeat }) => isSeat);
  const fade = `transition-opacity duration-300 ${isShown ? "" : "pointer-events-none opacity-0"}`;
  const hint = isVr
    ? "Put the phone in a VR headset. Tap to show the buttons."
    : canTilt
      ? "Turn your phone to look around."
      : "Drag to look around.";
  return (
    <div
      ref={box}
      onKeyDown={onKeyDown}
      className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-[max(0.6rem,env(safe-area-inset-top))_max(0.75rem,env(safe-area-inset-right))_max(0.6rem,env(safe-area-inset-bottom))_max(0.75rem,env(safe-area-inset-left))] *:pointer-events-auto"
    >
      <div className={`flex items-start justify-between gap-2 ${fade}`}>
        <button
          ref={leave}
          onClick={closeTheatre}
          aria-label="Leave the full screen"
          className={`${PILL} grid size-10 shrink-0 place-content-center hover:bg-board`}
        >
          <Icon path="M5 5l10 10M15 5L5 15" />
        </button>
        {is3d && (
          <div role="group" aria-label="Camera" className={`${PILL} flex p-0.5`}>
            {cameras.map(({ id, name }) => (
              <button
                key={id}
                aria-pressed={id === camera}
                onClick={() => chooseTheatreCamera(id)}
                className={CHOICE}
              >
                {name}
                <span className="sr-only"> camera</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex shrink-0 gap-2">
          {is3d && (
            <div role="group" aria-label="View" className={`${PILL} flex p-0.5`}>
              {MODES.map(({ id, name, about }) => (
                <button
                  key={id}
                  aria-pressed={id === mode}
                  onClick={() => chooseTheatreMode(id)}
                  className={`${CHOICE} aria-pressed:bg-lamp`}
                >
                  {name}
                  <span className="sr-only">, {about}</span>
                </button>
              ))}
            </div>
          )}
          {canPlayRadio && (
            <button
              aria-pressed={isRadioOn}
              aria-label="Listen to the commentary"
              onClick={isRadioOn ? stopRadio : startRadio}
              className={`${PILL} grid size-10 place-content-center hover:bg-board aria-pressed:bg-ball aria-pressed:text-night`}
            >
              <Speaker />
            </button>
          )}
        </div>
      </div>

      {mode !== "3d" && (
        <p
          role="status"
          className={`${PILL} pointer-events-none mx-auto w-fit px-4 py-1.5 text-center font-medium ${fade}`}
        >
          {hint}
        </p>
      )}

      {/* Two eyes would see two different halves of it. In a headset the big screen of the stadium has the score. */}
      {!isVr && (
        <div className="flex items-end justify-between gap-3">
          {snapshot && <ScoreBug snapshot={snapshot} caption={caption} />}
          <div className={`flex w-48 shrink-0 gap-1 ${PILL} p-1 ${fade}`}>
            <ReactionButtons isDisabled={!isLive} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The score as television shows it: small, in a corner, and always there. */
function ScoreBug({ snapshot, caption }: { snapshot: StateMessage; caption: React.ReactNode }) {
  const { state } = snapshot;
  const innings = currentInnings(state);
  const chase = chaseEquation(state);
  const over = innings.overs.at(-1);
  const batters = innings.batters.filter(
    ({ playerId }) => playerId === innings.strikerId || playerId === innings.nonStrikerId,
  );
  return (
    <section
      aria-label="Score"
      className="min-w-0 max-w-[min(34rem,68%)] overflow-hidden rounded-2xl bg-night/90"
    >
      <div className="numeric flex items-stretch">
        <p
          className="loud flex shrink-0 items-center gap-2 px-3 text-2xl leading-none text-night"
          style={{ background: teamColor(innings.battingTeamId) }}
        >
          <span className="text-base">{getTeam(innings.battingTeamId).code}</span>
          {innings.runs}/{innings.wickets}
        </p>
        <div className="min-w-0 px-3 py-1.5 text-sm leading-tight">
          <p className="truncate font-semibold">
            {formatOvers(innings.legalBalls)} overs
            {state.result ? `. ${state.result.text}` : chase && `. Need ${chase.runs} from ${chase.balls}`}
          </p>
          <p className="truncate text-dust">
            {batters.map(({ playerId, runs, balls }) => (
              <span key={playerId} className="mr-3">
                {getPlayer(playerId).shortName}{" "}
                <b className="font-semibold text-chalk">
                  {runs} ({balls})
                </b>
              </span>
            ))}
          </p>
        </div>
        <ol aria-label="Balls this over" className="hidden items-center gap-1 pr-3 md:flex">
          {over?.balls.slice(-6).map((label, index) => (
            <li key={index} className="flex">
              <BallChip label={label} size="sm" />
            </li>
          ))}
        </ol>
      </div>
      <p aria-hidden="true" className="truncate border-t border-line/50 px-3 py-1.5 text-sm">
        {caption}
      </p>
    </section>
  );
}

export function Icon({ path, className = "size-5" }: { path: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export function Speaker() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d="M3 8v4h3l4 3.500v-11L6 8z" fill="currentColor" strokeLinejoin="round" />
      <path d="M13 7.200a4 4 0 0 1 0 5.600M15.400 5a7 7 0 0 1 0 10" strokeLinecap="round" />
    </svg>
  );
}
