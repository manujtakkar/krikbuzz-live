import { useLayoutEffect, useRef, useState } from "react";
import { getTeam, type BallMessage } from "@krikbuzz/shared";
import { AdminPanel } from "../components/AdminPanel";
import { BallChip, spokenLabel } from "../components/BallChip";
import { CatchUpCard } from "../components/CatchUpCard";
import { Commentary } from "../components/Commentary";
import { ExtrasRow } from "../components/Extras";
import { NoMatchYet } from "../components/Notice";
import { ReplayNote, SimulationNote } from "../components/ReplayNote";
import { AtTheCrease } from "../components/Scoreboard";
import { Stadium } from "../components/Stadium";
import { SummaryCard } from "../components/SummaryCard";
import { MATCH } from "../lib/currentMatch";
import { languageStore, type Language } from "../lib/language";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { TWO_COLUMNS, useMedia } from "../lib/media";
import { replay } from "../lib/replay";
import { sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { whatIfPath } from "../lib/whatIfPath";

/** Enough to see what just happened. The rest is one tap away. */
const FIRST_BALLS = 6;

/** Newest ball first. `view` waits until a ball has got somewhere, and `live` already has it for the ground. */
export function LiveTab({ view, live }: { view: FeedView; live: FeedView }) {
  const session = useStore(sessionStore);
  const { snapshot, balls, summaries } = view.feed;
  const list = useRef<HTMLDivElement>(null);
  const newBalls = useSteadyScroll(list, balls);
  const round = balls.at(-1)?.round;
  // A replay must not tell its own result before the end.
  const latestSummary = summaries.find((each) => !MATCH.record || each.round === round);
  const isBreak = snapshot?.state.status === "complete" || (balls.length > 0 && balls.at(-1)!.over <= 2);
  const [showsAll, setShowsAll] = useState(false);
  const hasTwoColumns = useMedia(TWO_COLUMNS);
  const language = useStore(languageStore);
  // After a minute of live balls the news of a lost connection is old.
  const isRecent = view.missed !== null && balls.at(-1)!.seq - view.missed.to < 24;
  const missed = isRecent ? view.missed : null;
  // For a fan who has scrolled down the list grows, so the ball they are reading does not fall off its end.
  const limit = showsAll || missed ? undefined : FIRST_BALLS + newBalls;
  // At once, because the next ball would stop a smooth scroll on its way.
  const goToTop = () => scrollParent(list.current)?.scrollTo({ top: 0 });

  return (
    // This list keeps the reader's place by itself, so the browser must not move it as well.
    <div ref={list} className="relative [overflow-anchor:none]">
      {session?.user.role === "admin" && <AdminPanel />}
      {newBalls > 0 && (
        <button
          className="btn fixed bottom-20 whitespace-nowrap left-1/2 z-10 -translate-x-1/2 shadow-lg sideways:bottom-4 sideways:left-auto sideways:translate-x-0 lg:bottom-8 lg:left-auto lg:translate-x-0"
          onClick={goToTop}
        >
          {newBalls} new {newBalls === 1 ? "ball" : "balls"}, back to top
        </button>
      )}
      {/* Before the ground, because on a phone what follows the ground is out of view. */}
      {missed && (
        <CatchUpCard
          missed={missed}
          isComplete={balls[0]!.seq <= missed.from}
          onClose={() => matchFeed.dismissMissed()}
        />
      )}
      {!hasTwoColumns && (balls.length > 0 || view.status !== "offline") && (
        <Stadium view={live} snapshot={snapshot} className={`-mx-4 ${missed ? "mt-3" : "-mt-3"}`} />
      )}
      {MATCH.record ? <ReplayNote record={MATCH.record} /> : <SimulationNote />}
      {!hasTwoColumns && snapshot && balls.length > 0 && (
        <div className="py-3">
          <AtTheCrease snapshot={snapshot} />
        </div>
      )}
      {balls.length > 0 && <ExtrasRow />}
      {/* Only while the end of the innings is news. After that it is on the Scorecard tab. */}
      {latestSummary && isBreak && (
        <div className="mb-3">
          <SummaryCard summary={latestSummary} round={round ?? latestSummary.round} />
        </div>
      )}
      {balls.length === 0 ? (
        <NoMatchYet status={view.status} what="ball-by-ball commentary" />
      ) : (
        <ol aria-label="Ball by ball, newest first">
          {[...balls]
            .reverse()
            .slice(0, limit)
            .map((ball, index, all) => (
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
      {limit !== undefined && balls.length > limit && (
        <button className="btn btn-quiet my-4 w-full" onClick={() => setShowsAll(true)}>
          Show more balls
        </button>
      )}
    </div>
  );
}

const isNewOver = (ball: BallMessage, newer: BallMessage | undefined) =>
  !newer || newer.over !== ball.over || newer.innings !== ball.innings || newer.round !== ball.round;

/** The big moments stand out in a long list. */
const rowLook = ({ wicket, boundary }: BallMessage) =>
  wicket ? "bg-cherry text-chalk" : boundary === 6 ? "bg-lamp text-night" : boundary === 4 ? "bg-board" : "";

function BallRow(props: {
  ball: BallMessage;
  language: Language;
  isOverStart: boolean;
  /** True for a ball that was bowled while this device was offline. */
  wasMissed: boolean;
  onReplay(): void;
}) {
  const { ball, language, isOverStart, wasMissed, onReplay } = props;
  const look = rowLook(ball);
  return (
    <li>
      {isOverStart && (
        <h3 className="numeric mt-4 mb-1.5 flex justify-between px-1 text-lg text-chalk first:mt-0">
          <span>Over {ball.over}</span>
          <span>
            {getTeam(ball.battingTeamId).code} {ball.score.runs}/{ball.score.wickets}
          </span>
        </h3>
      )}
      <article
        data-seq={ball.seq}
        className={`flex gap-3 px-1 py-3.5 ${look ? `my-1.5 rounded-2xl px-3 ${look}` : "border-b border-line/35"} ${wasMissed ? "rounded-2xl ring-2 ring-lamp" : ""}`}
      >
        <div className="grid w-11 shrink-0 justify-items-center gap-0.5">
          <button
            className="rounded-full"
            title="Show this ball again"
            aria-label={`Ball ${ball.ballNumber}, ${spokenLabel(ball.label)}. Show it again`}
            onClick={onReplay}
          >
            <BallChip label={ball.label} />
          </button>
          <span className="numeric text-xs font-medium">{ball.ballNumber}</span>
        </div>
        <div className="min-w-0">
          <p className={`text-sm ${look ? "" : "text-dust"}`}>
            {ball.bowler} to {ball.batter}
            {ball.freeHit && <span className="font-bold"> (free hit)</span>}
          </p>
          <p className={`mt-0.5 leading-snug ${ball.wicket || ball.boundary ? "text-lg font-bold" : ""}`}>
            <Commentary ball={ball} language={language} />
          </p>
          {/* Only the big moments, so that the list stays calm. */}
          {(ball.wicket || ball.boundary) && (
            <a
              href={whatIfPath(ball)}
              aria-label={`What if ball ${ball.ballNumber} had been different?`}
              className="mt-2 inline-flex min-h-9 items-center rounded-full bg-night px-3.5 text-sm font-semibold text-chalk hover:bg-board"
            >
              What if?
            </a>
          )}
        </div>
      </article>
    </li>
  );
}

/**
 * New balls are added above what the reader is looking at. When they have scrolled down, move the
 * scroll position by the added height, so the text under their eyes stays still.
 * Returns how many balls arrived since they left the top.
 */
function useSteadyScroll(list: React.RefObject<HTMLDivElement | null>, balls: BallMessage[]): number {
  const lastSeq = balls.at(-1)?.seq ?? 0;
  const previous = useRef({ height: 0, balls });
  const [seenSeq, setSeenSeq] = useState(lastSeq);
  const [isAway, setIsAway] = useState(false);

  useLayoutEffect(() => {
    const scroller = scrollParent(list.current);
    if (!scroller) return;
    const { height, balls: before } = previous.current;
    // Only new balls push the text down. "Show more balls" adds height too, but below.
    if (before !== balls && height > 0 && scroller.scrollTop > 40) {
      scroller.scrollTop += scroller.scrollHeight - height;
    }
    previous.current = { height: scroller.scrollHeight, balls };
  });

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
