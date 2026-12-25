import { useEffect, useState } from "react";
import type { Feed } from "./feed";
import { HIT_AT, planPlay } from "./ground";
import { matchFeed, type FeedView } from "./matchFeed";
import { LESS_MOTION, useMedia } from "./media";
import { withPath } from "./path";

/** Every fan has the result within a second, also when a six is still in the air. */
const LATEST_MS = 900;
type Shown = Pick<Feed, "snapshot" | "balls">;
const seqOf = ({ balls }: Shown) => balls.at(-1)?.seq ?? 0;

/**
 * The match as somebody in the stand sees it: first the ball goes somewhere, and then the scoreboard changes.
 * Without this the score gives every ball away before it is hit. Only a fan who is watching the ground waits.
 */
export function useSettled(view: FeedView, isWatching: boolean): FeedView {
  const { feed, status, newsSeq } = view;
  const wantsLessMotion = useMedia(LESS_MOTION);
  const [shown, setShown] = useState<Shown>(feed);
  const latest = feed.balls.at(-1);
  const isOnItsWay =
    isWatching &&
    !wantsLessMotion &&
    status === "live" &&
    latest !== undefined &&
    latest.seq === newsSeq &&
    latest.seq === seqOf(shown) + 1 &&
    !document.hidden;
  if (!isOnItsWay && (shown.snapshot !== feed.snapshot || shown.balls !== feed.balls)) setShown(feed);

  const seq = isOnItsWay ? latest.seq : null;
  useEffect(() => {
    if (seq === null) return;
    const ball = matchFeed.get().feed.balls.find((each) => each.seq === seq);
    const play = ball && planPlay(withPath(ball));
    const wait = play?.moment ? Math.min(play.endsAt - 100, LATEST_MS) : HIT_AT + 150;
    const timer = setTimeout(() => setShown(matchFeed.get().feed), wait);
    return () => clearTimeout(timer);
  }, [seq]);

  return isOnItsWay ? { ...view, feed: { ...feed, snapshot: shown.snapshot, balls: shown.balls } } : view;
}
