import { useMemo, useState } from "react";
import type { BallMessage, Placard, StateMessage } from "@krikbuzz/shared";
import { effects } from "../effects/manager";
import { cameraStore, canDraw3d } from "../lib/camera";
import { useCaption } from "../lib/caption";
import { VIEW } from "../lib/ground";
import { languageStore } from "../lib/language";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { withPath } from "../lib/path";
import { HELD_UPRIGHT, LESS_MOTION, useMedia } from "../lib/media";
import { replayStore } from "../lib/replay";
import { useStore } from "../lib/store";
import { theatreStore } from "../lib/theatre";
import { LineText } from "./Commentary";
import { Ground } from "./Ground";
import { GroundControls, LanguageButton } from "./GroundControls";
import { CardButtons, MyCard, RaisedCards } from "./Placards";
import { Stadium3D } from "./Stadium3D";
import { NoiseMeter, ReactionButtons } from "./Reactions";
import { TheatreControls } from "./TheatreControls";

/** On a short screen it gives way, so that a phone shows everything from the score to the cards. */
const GROUND_HEIGHT = "max-h-[clamp(9rem,100dvh-26rem,42dvh)] sideways:max-h-none lg:max-h-none";

/** The live ground: the ball in words above it, the crowd around it, and the cards to wave below it. */
export function Stadium(props: {
  view: FeedView;
  /** The score to show, which changes only when the ball has got somewhere. */
  snapshot: StateMessage | null;
  className?: string;
}) {
  const { view, snapshot, className = "" } = props;
  const latest = view.feed.balls.at(-1);
  return (
    <section aria-label="The ground" className={className}>
      {latest ? (
        <LiveGround view={view} latest={latest} snapshot={snapshot} />
      ) : (
        <div
          className={`mt-16 grid aspect-[8/5] w-full place-items-center p-4 text-center text-chalk lg:mt-0 lg:aspect-auto lg:min-h-0 lg:flex-1 ${GROUND_HEIGHT}`}
        >
          {view.status === "offline" && "The ground opens again when you are back online."}
        </div>
      )}
    </section>
  );
}

function LiveGround(props: { view: FeedView; latest: BallMessage; snapshot: StateMessage | null }) {
  const { view, latest, snapshot } = props;
  // The ball that was already there when this opened is old news, so it does not move.
  const [firstSeq] = useState(latest.seq);
  const [myCard, setMyCard] = useState<{ id: number; placard: Placard } | null>(null);
  const replay = useStore(replayStore);
  const wantsLessMotion = useMedia(LESS_MOTION);
  const language = useStore(languageStore);
  const camera = useStore(cameraStore);

  const isLive = view.status === "live";
  const hasNews = isLive || view.status === "delayed";
  // The record of a real match does not say where a ball went, so there its path is drawn to fit.
  const ball = useMemo(() => withPath(replay ?? latest), [replay, latest]);
  const isMoving = !wantsLessMotion && (replay !== null || (hasNews && ball.seq !== firstSeq));
  const isOnTop = useStore(effects.ballOnTop) === ball.seq && replay === null;
  const { cards, crowd } = view.feed;
  const watching = crowd?.watching ?? 1;
  const [showsCards, setShowsCards] = useState(false);

  function wave(placard: Placard) {
    matchFeed.wave(placard);
    setMyCard((last) => ({ id: (last?.id ?? 0) + 1, placard }));
  }

  const theatre = useStore(theatreStore);
  const isTurned = useMedia(HELD_UPRIGHT) && theatre !== null;
  const is3d = useStore(canDraw3d) && (theatre !== null || camera !== "flat") && !wantsLessMotion;
  const words = useCaption(ball, language, isMoving && replay === null);
  const caption = <LineText line={words.line} ball={words.ball} />;
  const page = `relative aspect-[8/5] w-full overflow-hidden sideways:aspect-auto sideways:min-h-0 sideways:flex-1 lg:order-1 lg:aspect-auto lg:min-h-0 lg:flex-1 ${is3d ? "lg:overflow-visible" : "lg:mb-2 lg:rounded-2xl lg:bg-night"} ${GROUND_HEIGHT}`;
  return (
    <>
      {/* In view on every screen. Screen readers hear each ball already, so they skip this copy. */}
      <div className="flex h-16 shrink-0 items-center gap-3 bg-night px-4 sideways:h-7 lg:order-2 lg:mb-2 lg:h-auto lg:min-h-12 lg:w-xl lg:max-w-full lg:rounded-2xl lg:bg-night lg:pr-2 lg:pl-4">
        <p
          aria-hidden="true"
          data-testid="caption"
          className="min-w-0 text-lg leading-snug font-medium sideways:text-sm"
        >
          <span key={words.seq} className="fade-in line-clamp-2 sideways:line-clamp-1">
            {caption}
          </span>
        </p>
        <LanguageButton />
      </div>
      {/* The same box over the whole screen, so that the stadium goes on without a new start. */}
      <div
        data-part="ground"
        role={theatre ? "region" : undefined}
        aria-label={theatre ? "Full-screen stadium" : undefined}
        className={theatre ? `theatre ${isTurned ? "theatre-turned" : ""}` : page}
      >
        {is3d ? (
          <>
            <Stadium3D
              ball={ball}
              isMoving={isMoving}
              isOnTop={isOnTop}
              snapshot={snapshot}
              camera={theatre?.camera ?? (camera === "flat" ? "tv" : camera)}
              mode={theatre?.mode ?? null}
              isTurned={isTurned}
              showsNames={replay === null}
            />
            {theatre?.mode !== "vr" && (
              <svg
                viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
                className="pointer-events-none absolute inset-0 size-full"
                aria-hidden="true"
              >
                <RaisedCards cards={cards} />
                {myCard && <MyCard key={myCard.id} placard={myCard.placard} />}
              </svg>
            )}
          </>
        ) : (
          <Ground ball={ball} isMoving={isMoving} isOnTop={isOnTop}>
            <RaisedCards cards={wantsLessMotion ? cards.slice(-5) : cards} />
            {myCard && !wantsLessMotion && <MyCard key={myCard.id} placard={myCard.placard} />}
          </Ground>
        )}
        {theatre ? (
          <TheatreControls
            theatre={theatre}
            is3d={is3d}
            isLive={isLive}
            snapshot={snapshot}
            caption={caption}
          />
        ) : (
          <>
            {replay && (
              <p className="numeric absolute top-3 left-3 flex h-10 items-center rounded-full bg-night/80 px-3.5 text-sm font-semibold text-lamp">
                Replay, ball {ball.ballNumber}
              </p>
            )}
            <GroundControls />
          </>
        )}
      </div>
      <div className="flex items-center gap-1 bg-night px-3 py-2 sideways:py-0.5 lg:order-3 lg:w-fit lg:min-w-md lg:rounded-full lg:px-2 lg:py-1">
        {showsCards ? (
          <CardButtons onWave={wave} isDisabled={!isLive} />
        ) : (
          <ReactionButtons isDisabled={!isLive} />
        )}
        <button
          aria-pressed={showsCards}
          onClick={() => setShowsCards(!showsCards)}
          className="ml-1 h-10 shrink-0 rounded-full px-4 text-sm font-semibold text-dust ring-1 ring-line ring-inset hover:text-chalk aria-pressed:bg-board aria-pressed:text-chalk sideways:h-8"
        >
          Cards
        </button>
        <span className="px-2">
          <NoiseMeter watching={watching} />
        </span>
      </div>
    </>
  );
}
