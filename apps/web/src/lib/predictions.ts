import type { Prediction } from "@krikbuzz/shared";
import { api } from "./api";
import { decide } from "./match";
import { matchFeed } from "./matchFeed";
import { sessionStore } from "./session";
import { Store } from "./store";

interface View {
  /** Newest first. Null until loaded, and while nobody is logged in. */
  list: Prediction[] | null;
  /** Why there is no list. */
  error: string | null;
}
const NOTHING: View = { list: null, error: null };

/**
 * This fan's predictions. They are loaded once, and decided here as soon as the page has seen the over. So
 * the end of an over does not send every fan to the server at the same moment.
 */
class MyPredictions extends Store<View> {
  /** Follows the match and the login until the returned function is called. */
  start(): () => void {
    let wasLive = false;
    const stops = [
      matchFeed.subscribe(() => {
        const isLive = matchFeed.get().status === "live";
        // Also after a lost connection, because a whole match may have passed.
        if (isLive && !wasLive) void this.load();
        wasLive = isLive;
        this.decide();
      }),
      sessionStore.subscribe(() => {
        this.set(NOTHING);
        void this.load();
      }),
    ];
    return () => stops.forEach((stop) => stop());
  }

  load = async (): Promise<void> => {
    const session = sessionStore.get();
    if (!session) return;
    void loadLeaderboard();
    const answer = await api.myPredictions().catch((problem: Error) => problem);
    if (sessionStore.get() !== session) return; // This fan has logged out meanwhile.
    if (answer instanceof Error) {
      // A list from before is better than an error.
      return this.update((view) => (view.list ? view : { ...view, error: answer.message }));
    }
    this.set({ list: answer.predictions, error: null });
    this.decide();
  };

  add(prediction: Prediction): void {
    this.update((view) => ({ ...view, list: [prediction, ...(view.list ?? [])] }));
  }

  private decide(): void {
    const { snapshot } = matchFeed.get().feed;
    const { list } = this.get();
    if (!snapshot || !list?.some((each) => each.status === "pending")) return;
    const decided = decide(list, snapshot);
    if (decided.some((each, index) => each !== list[index])) {
      this.update((view) => ({ ...view, list: decided }));
    }
  }
}

export const myPredictions = new MyPredictions(NOTHING);

/** Every over that ends brings a new leaderboard. Until then the current one has to be asked for. */
export async function loadLeaderboard(): Promise<void> {
  if (matchFeed.get().feed.leaderboard) return;
  const answer = await api.leaderboard().catch(() => null);
  if (!answer) return; // The next over brings it anyway.
  matchFeed.update((view) => ({
    ...view,
    feed: { ...view.feed, leaderboard: view.feed.leaderboard ?? answer.leaderboard },
  }));
}
