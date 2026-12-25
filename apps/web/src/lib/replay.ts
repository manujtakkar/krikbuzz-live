import type { BallMessage } from "@krikbuzz/shared";
import { Store } from "./store";

/** The older ball that the ground is showing again, or null while it is live. */
export const replayStore = new Store<BallMessage | null>(null);

const REPLAY_MS = 2_600;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Shows one ball again, then goes back to the live match. The score never waits for it. */
export function replay(ball: BallMessage): void {
  clearTimeout(timer);
  replayStore.set(ball);
  timer = setTimeout(() => replayStore.set(null), REPLAY_MS);
}
