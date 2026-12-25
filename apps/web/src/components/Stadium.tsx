import { useState } from "react";
import type { BallMessage, Placard } from "@krikbuzz/shared";
import { effects } from "../effects/manager";
import { cameraStore, canDraw3d } from "../lib/camera";
import { VIEW } from "../lib/ground";
import { languageStore } from "../lib/language";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { HELD_UPRIGHT, LESS_MOTION, useMedia } from "../lib/media";
import { replayStore } from "../lib/replay";
import { useStore } from "../lib/store";
import { theatreStore } from "../lib/theatre";
import { Commentary } from "./Commentary";
import { Ground } from "./Ground";
import { CameraButtons, GroundControls, LanguageButton } from "./GroundControls";
import { CardButtons, MyCard, RaisedCards } from "./Placards";
import { Stadium3D } from "./Stadium3D";
import { NoiseMeter, ReactionButtons } from "./Reactions";
import { TheatreControls } from "./TheatreControls";

/** On a short screen it gives way, so that a phone shows everything from the score to the cards. */
const GROUND_HEIGHT = "max-h-[clamp(8rem,100dvh-31.25rem,27dvh)] sideways:max-h-none lg:max-h-none";

/** The live ground: the ball in words above it, the crowd around it, and the cards to wave below it. */
export function Stadium({ view, className = "" }: { view: FeedView; className?: string }) {
  const latest = view.feed.balls.at(-1);
  return (
    <section aria-label="The ground" className={className}>
      {latest ? (
        <LiveGround view={view} latest={latest} />
      ) : (
        <div
          className={`mt-13 grid aspect-[8/5] w-full place-items-center p-4 text-center text-chalk lg:mt-0 lg:aspect-auto lg:min-h-0 lg:flex-1 ${GROUND_HEIGHT}`}
        >
          {view.status === "offline" && "The ground opens again when you are back online."}
        </div>
      )}
    </section>
  );
}

function LiveGround({ view, latest }: { view: FeedView; latest: BallMessage }) {
  // The ball that was already there when this opened is old news, so it does not move.
  const [firstSeq] = useState(latest.seq);
  const [myCard, setMyCard] = useState<{ id: number; placard: Placard } | null>(null);
  const replay = useStore(replayStore);
  const wantsLessMotion = useMedia(LESS_MOTION);
  const language = useStore(languageStore);
  const camera = useStore(cameraStore);

  const isLive = view.status === "live";
  const hasNews = isLive || view.status === "delayed";
  const ball = replay ?? latest;
  const isMoving = !wantsLessMotion && (replay !== null || (hasNews && ball.seq !== firstSeq));
  const isOnTop = useStore(effects.ballOnTop) === ball.seq && replay === null;
  const { cards, crowd } = view.feed;
  const watching = crowd?.watching ?? 1;

  function wave(placard: Placard) {
    matchFeed.wave(placard);
    setMyCard((last) => ({ id: (last?.id ?? 0) + 1, placard }));
  }

  const theatre = useStore(theatreStore);
  const isTurned = useMedia(HELD_UPRIGHT) && theatre !== null;
  const is3d = useStore(canDraw3d) && (theatre !== null || camera !== "flat") && !wantsLessMotion;
  const caption = <Commentary ball={ball} language={language} />;
  const page = `relative aspect-[8/5] w-full overflow-hidden sideways:aspect-auto sideways:min-h-0 sideways:flex-1 lg:order-1 lg:aspect-auto lg:min-h-0 lg:flex-1 ${is3d ? "lg:overflow-visible" : "lg:mb-2 lg:rounded-2xl lg:bg-night"} ${GROUND_HEIGHT}`;
  return (
    <>
      {/* In view on every screen. Screen readers hear each ball already, so they skip this copy. */}
      <div className="flex h-13 shrink-0 items-center gap-2 bg-board-dark px-3 sideways:h-7 lg:order-2 lg:mb-2 lg:h-auto lg:min-h-12 lg:w-fit lg:max-w-full lg:rounded-2xl lg:bg-night lg:pr-2 lg:pl-4">
        <p
          aria-hidden="true"
          data-testid="caption"
          className="min-w-0 leading-snug font-medium sideways:text-sm lg:text-lg"
        >
          <span key={ball.seq} className="drop-in line-clamp-2 sideways:line-clamp-1">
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
              snapshot={view.feed.snapshot}
              camera={theatre?.camera ?? (camera === "flat" ? "tv" : camera)}
              mode={theatre?.mode ?? null}
              isTurned={isTurned}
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
            snapshot={view.feed.snapshot}
            caption={caption}
          />
        ) : (
          <>
            <div className="numeric absolute top-2 left-2 flex h-9 items-center gap-2.5 rounded-full bg-night/90 px-3 text-sm font-semibold lg:left-0">
              {replay ? (
                <p className="text-lamp">Replay, ball {ball.ballNumber}</p>
              ) : (
                <p>{ball.ballNumber}</p>
              )}
              <p className="font-medium text-dust">{watching} watching</p>
              <NoiseMeter watching={watching} />
            </div>
            <GroundControls />
            <CameraButtons isShown={!wantsLessMotion} />
          </>
        )}
      </div>
      <div className="flex gap-0.5 bg-pitch p-1 sideways:py-0.5 lg:order-3 lg:w-fit lg:min-w-md lg:rounded-full lg:bg-night">
        <CardButtons onWave={wave} isDisabled={!isLive} />
        <ReactionButtons isDisabled={!isLive} />
      </div>
    </>
  );
}
