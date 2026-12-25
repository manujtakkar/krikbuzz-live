import { type BallMessage, type MatchState, type StateMessage } from "@krikbuzz/shared";
import { useMemo, type ReactNode } from "react";
import { Ground } from "../components/Ground";
import { Stadium3D } from "../components/Stadium3D";
import { canDraw3d } from "../lib/camera";
import { LESS_MOTION, useMedia } from "../lib/media";
import { useStore } from "../lib/store";
import type { CameraView } from "../stadium/scene";

/** The stadium as a film screen: it shows any ball, real or imagined, with a score that is given to it. */
export function StoryStage(props: {
  ball: BallMessage;
  /** What the big screen in the stadium says. */
  state: MatchState;
  isMoving: boolean;
  isSlow: boolean;
  camera: CameraView;
  children?: ReactNode;
}) {
  const { ball, state, isSlow, camera, children } = props;
  const wantsLessMotion = useMedia(LESS_MOTION);
  const is3d = useStore(canDraw3d) && !wantsLessMotion;
  const isMoving = props.isMoving && !wantsLessMotion;
  const snapshot = useMemo(
    (): StateMessage => ({ type: "state", matchId: ball.matchId, title: "", round: 1, lastSeq: 0, state }),
    [ball.matchId, state],
  );
  return (
    <div
      data-part="ground"
      className="relative aspect-[8/5] w-full overflow-hidden bg-night sm:aspect-video lg:rounded-3xl"
    >
      {is3d ? (
        <Stadium3D
          ball={ball}
          isMoving={isMoving}
          snapshot={snapshot}
          camera={camera}
          mode={null}
          isTurned={false}
          isBoxed
          isSlowMotion={isSlow}
        />
      ) : (
        <Ground ball={ball} isMoving={isMoving} isOnTop={false} />
      )}
      {children}
    </div>
  );
}
