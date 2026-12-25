import { CrowdSound } from "./crowdSound";
import { cameraStore, type Camera } from "./camera";
import { HIT_AT, planPlay } from "./ground";
import { withPath } from "./path";
import { matchFeed } from "./matchFeed";
import { radioStore } from "./radio";
import { Store } from "./store";

/**
 * The stadium over the whole screen, sideways. "3d" is a picture to steer with a finger. "9d" adds what a
 * phone can do beyond that: turn it to look around, the sound of the crowd, and a knock in the hand when the
 * bat meets the ball. "vr" is the same as two pictures, one for each eye, for a headset that holds a phone.
 */
export type TheatreMode = "3d" | "9d" | "vr";
/** The drawn ground has no place here, but a camera that the fan steers has. */
export type TheatreCamera = Exclude<Camera, "flat"> | "free";
export interface Theatre {
  mode: TheatreMode;
  camera: TheatreCamera;
}

/** Null while it is closed. */
export const theatreStore = new Store<Theatre | null>(null);
/** False when this device has no sensor, or its owner does not allow it. A finger then does the same. */
export const hasSensor = new Store<boolean>(false);

type LockableOrientation = ScreenOrientation & { lock?(to: "landscape"): Promise<void> };
type AskingSensor = typeof DeviceOrientationEvent & { requestPermission?(): Promise<"granted" | "denied"> };
type Turn = (angles: { alpha: number; beta: number; gamma: number }) => void;

let onTurn: Turn | null = null;
let crowd: CrowdSound | null = null;
let stops: (() => void)[] = [];
let wakeLock: WakeLockSentinel | null = null;
let wasFullscreen = false;

/** Must be called from a tap, because browsers allow a full screen, a sensor and sound only then. */
export function openTheatre(): void {
  if (theatreStore.get()) return;
  const camera = cameraStore.get();
  theatreStore.set({ mode: "3d", camera: camera === "flat" ? "auto" : camera });
  void enterFullscreen();
  void navigator.wakeLock?.request("screen").then(
    (lock) => (theatreStore.get() ? (wakeLock = lock) : void lock.release()),
    () => {},
  );
  const onKey = (event: KeyboardEvent) => event.key === "Escape" && closeTheatre();
  // The back button of a phone and the Escape key leave the full screen first, and this goes with it.
  const onChange = () => {
    if (document.fullscreenElement) wasFullscreen = true;
    else if (wasFullscreen) closeTheatre();
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("fullscreenchange", onChange);
  stops = [
    () => document.removeEventListener("keydown", onKey),
    () => document.removeEventListener("fullscreenchange", onChange),
  ];
}

export function closeTheatre(): void {
  if (!theatreStore.get()) return;
  theatreStore.set(null);
  stopSenses();
  for (const stop of stops) stop();
  stops = [];
  wasFullscreen = false;
  void wakeLock?.release().catch(() => {});
  wakeLock = null;
  screen.orientation?.unlock?.();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

/** The whole page goes full screen, not only the ground, so that the match effects still lie over it. */
async function enterFullscreen(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as LockableOrientation).lock?.("landscape");
  } catch {
    // iPhones and computers do not lock the screen. The picture is then turned by the page where needed.
  }
}

export function chooseTheatreCamera(camera: TheatreCamera): void {
  theatreStore.update((now) => now && { ...now, camera });
}

export function chooseTheatreMode(mode: TheatreMode): void {
  const now = theatreStore.get();
  if (!now || now.mode === mode) return;
  // A camera that flies by itself makes people sick when they look around at the same time.
  const isSeat = now.camera === "tv" || now.camera === "bowler" || now.camera === "batter";
  theatreStore.set({ mode, camera: mode === "3d" || isSeat ? now.camera : "tv" });
  if (mode === "3d") stopSenses();
  else if (now.mode === "3d") startSenses();
}

/** The scene listens here for the way the phone is held. */
export function listenToTurns(listener: Turn): () => void {
  onTurn = listener;
  return () => {
    if (onTurn === listener) onTurn = null;
  };
}

let stopFeeling: (() => void)[] = [];

function startSenses(): void {
  const isStill = () => theatreStore.get() === null || theatreStore.get()!.mode === "3d";
  const onOrientation = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
    if (alpha === null || beta === null || gamma === null) return;
    hasSensor.set(true);
    onTurn?.({ alpha, beta, gamma });
  };
  const Sensor = (window as { DeviceOrientationEvent?: AskingSensor }).DeviceOrientationEvent;
  void (async () => {
    // An iPhone asks its owner first.
    const answer = await Sensor?.requestPermission?.().catch(() => "denied" as const);
    if (answer !== "denied" && !isStill()) window.addEventListener("deviceorientation", onOrientation);
  })();

  const tune = () => {
    // The radio has a crowd of its own.
    if (radioStore.get()) {
      crowd?.stop();
      crowd = null;
    } else if ("AudioContext" in window) crowd ??= new CrowdSound();
  };
  tune();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const buzzAt = (at: number, pattern: number[]) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      navigator.vibrate?.(pattern);
    }, at);
    timers.add(timer);
  };
  stopFeeling = [
    () => window.removeEventListener("deviceorientation", onOrientation),
    radioStore.subscribe(tune),
    matchFeed.onLive((message) => {
      if (message.type !== "ball" || document.hidden) return;
      const play = planPlay(withPath(message));
      crowd?.play(play);
      if (play.line.length > 0) buzzAt(HIT_AT, [18]);
      if (play.moment) buzzAt(play.endsAt, play.moment === "four" ? [40, 40, 40] : [70, 40, 70, 40, 140]);
    }),
    () => timers.forEach(clearTimeout),
  ];
}

function stopSenses(): void {
  for (const stop of stopFeeling) stop();
  stopFeeling = [];
  hasSensor.set(false);
  crowd?.stop();
  crowd = null;
  navigator.vibrate?.(0);
}
