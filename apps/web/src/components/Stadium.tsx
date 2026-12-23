import { useState } from "react";
import type { BallMessage, Placard } from "@krikbuzz/shared";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { LESS_MOTION, useMedia } from "../lib/media";
import { replayStore } from "../lib/replay";
import { useStore } from "../lib/store";
import { Ground } from "./Ground";
import { GroundControls } from "./GroundControls";
import { CardButtons, MyCard, RaisedCards } from "./Placards";

/** The live ground, with the crowd around it and the cards to wave below it. */
export function Stadium({ view, className = "" }: { view: FeedView; className?: string }) {
  const latest = view.feed.balls.at(-1);
  return (
    <section aria-label="The ground" className={className}>
      {latest ? (
        <LiveGround view={view} latest={latest} />
      ) : (
        <div className="aspect-[8/5] max-h-[27dvh] w-full bg-pitch sideways:max-h-none lg:max-h-none lg:rounded-lg" />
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

  const isLive = view.status === "live";
  const hasNews = isLive || view.status === "delayed";
  const ball = replay ?? latest;
  const isMoving = !wantsLessMotion && (replay !== null || (hasNews && ball.seq !== firstSeq));
  const { cards, crowd } = view.feed;

  function wave(placard: Placard) {
    matchFeed.wave(placard);
    setMyCard((last) => ({ id: (last?.id ?? 0) + 1, placard }));
  }

  return (
    <>
      <div className="relative aspect-[8/5] max-h-[27dvh] w-full overflow-hidden bg-night sideways:aspect-auto sideways:max-h-none sideways:min-h-0 sideways:flex-1 lg:aspect-auto lg:max-h-none lg:min-h-0 lg:flex-1 lg:rounded-lg">
        <Ground ball={ball} isMoving={isMoving}>
          <RaisedCards cards={wantsLessMotion ? cards.slice(-5) : cards} />
          {myCard && !wantsLessMotion && <MyCard key={myCard.id} placard={myCard.placard} />}
        </Ground>
        <p className="numeric absolute top-2 left-2 rounded-plate bg-night/80 px-2 py-0.5 text-sm font-medium">
          {replay ? (
            <span className="text-lamp">Replay, ball {ball.ballNumber}</span>
          ) : (
            `Ball ${ball.ballNumber}`
          )}
        </p>
        <GroundControls />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2 sideways:py-1 lg:px-0 lg:pb-0">
        <CardButtons onWave={wave} isDisabled={!isLive} />
        <p className="numeric text-right text-sm leading-tight text-dust">
          <b className="font-semibold text-chalk">{crowd?.watching ?? 1}</b> watching
        </p>
      </div>
    </>
  );
}
