import { useLayoutEffect, useRef, useState } from "react";
import { getTeam, type BallMessage } from "@krikbuzz/shared";
import { AdminPanel } from "../components/AdminPanel";
import { BallChip, spokenLabel } from "../components/BallChip";
import { CatchUpCard } from "../components/CatchUpCard";
import { Notice } from "../components/Notice";
import { ReplayNote } from "../components/ReplayNote";
import { Stadium } from "../components/Stadium";
import { SummaryCard } from "../components/SummaryCard";
import { MATCH } from "../lib/currentMatch";
import { languageStore, lineOf, type Language } from "../lib/language";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { TWO_COLUMNS, useMedia } from "../lib/media";
import { replay } from "../lib/replay";
import { sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

/** Newest ball first. */
export function LiveTab({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const { snapshot, balls, summaries } = view.feed;
  const list = useRef<HTMLDivElement>(null);
  const newBalls = useSteadyScroll(list, balls);
  const round = balls.at(-1)?.round;
  // A replay must not tell its own result before the end.
  const latestSummary = summaries.find((each) => !MATCH.record || each.round === round);
  const hasTwoColumns = useMedia(TWO_COLUMNS);
  const language = useStore(languageStore);
  // After a minute of live balls the news of a lost connection is old.
  const isRecent = view.missed !== null && balls.at(-1)!.seq - view.missed.to < 24;
  const missed = isRecent ? view.missed : null;
  // At once, because the next ball would stop a smooth scroll on its way.
  const goToTop = () => scrollParent(list.current)?.scrollTo({ top: 0 });

  return (
    // This list keeps the reader's place by itself, so the browser must not move it as well.
    <div ref={list} className="relative [overflow-anchor:none]">
      {session?.user.role === "admin" && <AdminPanel />}
      {newBalls > 0 && (
        <button
          className="btn fixed bottom-20 left-1/2 z-10 -translate-x-1/2 shadow-lg sideways:bottom-4 sideways:left-auto sideways:translate-x-0 lg:bottom-8 lg:left-auto lg:translate-x-0"
          onClick={goToTop}
        >
          {newBalls} new {newBalls === 1 ? "ball" : "balls"}, back to top
        </button>
      )}
      {!hasTwoColumns && <Stadium view={view} className="-mx-3 -mt-3 mb-1" />}
      {MATCH.record && <ReplayNote record={MATCH.record} />}
      {missed && (
        <CatchUpCard
          missed={missed}
          isComplete={balls[0]!.seq <= missed.from}
          onClose={() => matchFeed.dismissMissed()}
        />
      )}
      {latestSummary && (
        // Open while the end of the innings is fresh. The key makes a new summary start open again.
        <div key={`${latestSummary.round}-${latestSummary.innings}`} className="mb-3">
          <SummaryCard
            summary={latestSummary}
            round={round ?? latestSummary.round}
            isOpen={snapshot?.state.status === "complete" || (balls.length > 0 && balls.at(-1)!.over <= 2)}
          />
        </div>
      )}
      {balls.length === 0 ? (
        <Notice>
          {view.status === "offline" || view.savedAt
            ? "Ball-by-ball updates will appear here when you are back online."
            : "Waiting for the first ball…"}
        </Notice>
      ) : (
        <ol aria-label="Ball by ball, newest first">
          {[...balls].reverse().map((ball, index, all) => (
            <BallRow
              key={ball.seq}
              ball={ball}
              language={language}
              isOverStart={isNewOver(ball, all[index - 1])}
              onReplay={() => {
                replay(ball);
                if (!hasTwoColumns) goToTop();
              }}
              wasMissed={missed !== null && ball.seq >= missed.from && ball.seq <= missed.to}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

const isNewOver = (ball: BallMessage, newer: BallMessage | undefined) =>
  !newer || newer.over !== ball.over || newer.innings !== ball.innings || newer.round !== ball.round;

function BallRow(props: {
  ball: BallMessage;
  language: Language;
  isOverStart: boolean;
  /** True for a ball that was bowled while this device was offline. */
  wasMissed: boolean;
  onReplay(): void;
}) {
  const { ball, language, isOverStart, wasMissed, onReplay } = props;
  const line = lineOf(ball, language);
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
      <article
        data-seq={ball.seq}
        className={`flex gap-3 border-b border-line/50 px-1 py-2.5 ${wasMissed ? "bg-board-dark shadow-[inset_3px_0_0_var(--color-lamp)]" : ""}`}
      >
        <div className="grid w-11 shrink-0 justify-items-center gap-0.5">
          <button
            className="rounded-plate"
            title="Show this ball again"
            aria-label={`Ball ${ball.ballNumber}, ${spokenLabel(ball.label)}. Show it again`}
            onClick={onReplay}
          >
            <BallChip label={ball.label} />
          </button>
          <span className="numeric text-xs text-dust">{ball.ballNumber}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-dust">
            {ball.bowler} to {ball.batter}
            {ball.freeHit && <span className="font-semibold text-lamp"> (free hit)</span>}
          </p>
          <p className="leading-snug">
            {line ? (
              <span lang={line.language}>{line.text}</span>
            ) : (
              <span className="text-dust">{plainResult(ball)}</span>
            )}
            {line?.source === "ai" && (
              <abbr
                title="Written by AI from the ball data, and checked against it"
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
