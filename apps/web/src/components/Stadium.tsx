import { useState } from "react";
import type { BallMessage, Placard } from "@krikbuzz/shared";
import { effects } from "../effects/manager";
import { cameraStore, canDraw3d } from "../lib/camera";
import { VIEW } from "../lib/ground";
import { languageStore } from "../lib/language";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { LESS_MOTION, useMedia } from "../lib/media";
import { replayStore } from "../lib/replay";
import { useStore } from "../lib/store";
import { Commentary } from "./Commentary";
import { EffectsSwitch } from "./EffectsSwitch";
import { Ground } from "./Ground";
import { CameraButtons, GroundControls } from "./GroundControls";
import { CardButtons, MyCard, RaisedCards } from "./Placards";
import { Stadium3D } from "./Stadium3D";
import { NoiseMeter, ReactionButtons } from "./Reactions";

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

  const is3d = useStore(canDraw3d) && camera !== "flat" && !wantsLessMotion;
  return (
    <>
      {/* In view on every screen. Screen readers hear each ball already, so they skip this copy. */}
      <p
        aria-hidden="true"
        data-testid="caption"
        className="flex h-13 shrink-0 items-center bg-board-dark px-3 leading-snug font-medium sideways:h-7 sideways:text-sm lg:order-2 lg:mb-2 lg:h-auto lg:min-h-12 lg:w-fit lg:max-w-full lg:rounded-xl lg:bg-night lg:px-4 lg:text-lg"
      >
        <span key={ball.seq} className="drop-in line-clamp-2 sideways:line-clamp-1">
          <Commentary ball={ball} language={language} />
        </span>
      </p>
      <div
        data-part="ground"
        className={`relative aspect-[8/5] w-full overflow-hidden sideways:aspect-auto sideways:min-h-0 sideways:flex-1 lg:order-1 lg:aspect-auto lg:min-h-0 lg:flex-1 ${is3d ? "lg:overflow-visible" : "lg:mb-2 lg:rounded-2xl lg:bg-night"} ${GROUND_HEIGHT}`}
      >
        {is3d ? (
          <>
            <Stadium3D ball={ball} isMoving={isMoving} snapshot={view.feed.snapshot} />
            <svg
              viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
              className="pointer-events-none absolute inset-0 size-full"
              aria-hidden="true"
            >
              <RaisedCards cards={cards} />
              {myCard && <MyCard key={myCard.id} placard={myCard.placard} />}
            </svg>
          </>
        ) : (
          <Ground ball={ball} isMoving={isMoving} isOnTop={isOnTop}>
            <RaisedCards cards={wantsLessMotion ? cards.slice(-5) : cards} />
            {myCard && !wantsLessMotion && <MyCard key={myCard.id} placard={myCard.placard} />}
          </Ground>
        )}
        <p className="numeric absolute top-2 left-2 rounded-full bg-night px-3 py-1 text-sm font-semibold lg:left-0">
          {replay ? (
            <span className="text-lamp">Replay, ball {ball.ballNumber}</span>
          ) : (
            `Ball ${ball.ballNumber}`
          )}
        </p>
        <GroundControls />
        <CameraButtons isShown={!wantsLessMotion} />
      </div>
      <div className="px-3 pt-2 sideways:pt-1 lg:order-3 lg:flex lg:gap-6 lg:rounded-2xl lg:bg-night lg:px-3 lg:py-2">
        <div className="flex gap-1.5 lg:flex-1">
          <CardButtons onWave={wave} isDisabled={!isLive} />
          <ReactionButtons isDisabled={!isLive} />
        </div>
        {/* On a line of its own on phones, beside the buttons where there is room. */}
        <div className="flex items-center justify-between gap-3 text-sm whitespace-nowrap text-dust lg:gap-6">
          <p className="numeric">
            <b className="font-semibold text-chalk">{watching}</b> watching
          </p>
          <NoiseMeter watching={watching} />
          <EffectsSwitch />
        </div>
      </div>
    </>
  );
}
