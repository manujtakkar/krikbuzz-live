import { useLayoutEffect, useRef, useState } from "react";
import { getTeam, type BallMessage } from "@krikbuzz/shared";
import { AdminPanel } from "../components/AdminPanel";
import { BallChip } from "../components/BallChip";
import { Notice } from "../components/Notice";
import { SummaryCard } from "../components/SummaryCard";
import type { FeedView } from "../lib/matchFeed";
import { sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

/** Newest ball first. */
export function LiveTab({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const { balls, summaries } = view.feed;
  const list = useRef<HTMLDivElement>(null);
  const newBalls = useSteadyScroll(list, balls);
  const latestSummary = summaries[0];

  return (
    <div ref={list} className="relative">
      {session?.user.role === "admin" && <AdminPanel />}
      {newBalls > 0 && (
        <button
          className="btn fixed bottom-20 left-1/2 z-10 -translate-x-1/2 shadow-lg lg:bottom-8 lg:left-auto lg:translate-x-0"
          onClick={() => scrollParent(list.current)?.scrollTo({ top: 0, behavior: "smooth" })}
        >
          {newBalls} new {newBalls === 1 ? "ball" : "balls"}, back to top
        </button>
      )}
      {latestSummary && <SummaryCard summary={latestSummary} />}
      {balls.length === 0 ? (
        <Notice>
          {view.status === "offline" || view.savedAt
            ? "Ball-by-ball updates will appear here when you are back online."
            : "Waiting for the first ball…"}
        </Notice>
      ) : (
        <ol aria-label="Ball by ball, newest first">
          {[...balls].reverse().map((ball, index, all) => (
            <BallRow key={ball.seq} ball={ball} isOverStart={isNewOver(ball, all[index - 1])} />
          ))}
        </ol>
      )}
    </div>
  );
}

const isNewOver = (ball: BallMessage, newer: BallMessage | undefined) =>
  !newer || newer.over !== ball.over || newer.innings !== ball.innings || newer.round !== ball.round;

function BallRow({ ball, isOverStart }: { ball: BallMessage; isOverStart: boolean }) {
  return (
    <li>
      {isOverStart && (
        <h3 className="numeric mt-3 flex justify-between border-b border-line px-1 pb-1 text-lg text-dust first:mt-0">
          <span>Over {ball.over}</span>
          <span>
            {getTeam(ball.battingTeamId).code} {ball.score.runs}/{ball.score.wickets}
          </span>
        </h3>
      )}
      <article data-seq={ball.seq} className="flex gap-3 border-b border-line/50 px-1 py-2.5">
        <div className="grid w-11 shrink-0 justify-items-center gap-0.5">
          <BallChip label={ball.label} />
          <span className="numeric text-xs text-dust">{ball.ballNumber}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-dust">
            {ball.bowler} to {ball.batter}
            {ball.freeHit && <span className="font-semibold text-lamp"> (free hit)</span>}
          </p>
          <p className="leading-snug">
            {ball.commentary ?? <span className="text-dust">{plainResult(ball)}</span>}
            {ball.commentarySource === "ai" && (
              <abbr
                title="Commentary written by AI from the ball data"
                className="ml-1.5 rounded-sm border border-line px-1 align-middle text-xs text-dust no-underline"
              >
                AI
              </abbr>
            )}
          </p>
        </div>
      </article>
    </li>
  );
}

/** Shown for the moment before commentary arrives. */
function plainResult(ball: BallMessage): string {
  if (ball.wicket) return `Wicket. ${ball.playerOut} is out.`;
  return ball.runs === 0 ? "No run." : `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}.`;
}

/**
 * New balls are added above what the reader is looking at. When they have scrolled down, move the
 * scroll position by the added height, so the text under their eyes stays still.
 * Returns how many balls arrived since they left the top.
 */
function useSteadyScroll(list: React.RefObject<HTMLDivElement | null>, balls: BallMessage[]): number {
  const lastSeq = balls.at(-1)?.seq ?? 0;
  const previousHeight = useRef(0);
  const [seenSeq, setSeenSeq] = useState(lastSeq);
  const [isAway, setIsAway] = useState(false);

  useLayoutEffect(() => {
    const scroller = scrollParent(list.current);
    if (!scroller) return;
    const added = scroller.scrollHeight - previousHeight.current;
    if (previousHeight.current > 0 && scroller.scrollTop > 40) scroller.scrollTop += added;
    previousHeight.current = scroller.scrollHeight;
  }, [list, balls]);

  useLayoutEffect(() => {
    const scroller = scrollParent(list.current);
    if (!scroller) return;
    const onScroll = () => setIsAway(scroller.scrollTop > 40);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [list]);

  // Remember the newest ball seen for as long as the reader is at the top.
  if (!isAway && seenSeq !== lastSeq) setSeenSeq(lastSeq);
  return isAway ? balls.filter((ball) => ball.seq > seenSeq).length : 0;
}

function scrollParent(element: HTMLElement | null): HTMLElement | null {
  return element?.closest<HTMLElement>("[data-scroller]") ?? null;
}
