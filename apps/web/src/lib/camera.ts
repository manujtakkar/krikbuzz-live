import { Store } from "./store";

/** "flat" is the drawn ground, which every device can show. */
export type Camera = "tv" | "bowler" | "batter" | "drone" | "auto" | "flat";
export const CAMERAS: readonly { id: Camera; name: string }[] = [
  { id: "tv", name: "TV" },
  { id: "bowler", name: "Bowler" },
  { id: "batter", name: "Batter" },
  { id: "drone", name: "Drone" },
  { id: "auto", name: "Auto" },
  { id: "flat", name: "Flat" },
];

const STORAGE_KEY = "krikbuzz.camera";

function readSaved(): Camera {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return CAMERAS.find(({ id }) => id === saved)?.id ?? "tv";
  } catch {
    return "tv";
  }
}

/** From where this fan watches, remembered on this device. */
export const cameraStore = new Store<Camera>(readSaved());
/** Where the ball is on the screen now. The 3D stadium sets it while it is on the page. */
export const ballProbe: { now: (() => { x: number; y: number } | null) | null } = { now: null };
/** False once this device has shown that it cannot draw the stadium fast enough. */
export const canDraw3d = new Store<boolean>(true);

export function chooseCamera(camera: Camera): void {
  try {
    localStorage.setItem(STORAGE_KEY, camera);
  } catch {
    // Private browsing can block storage. The choice then lasts until the page closes.
  }
  cameraStore.set(camera);
}
