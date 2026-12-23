import { useEffect, useRef, useState } from "react";
import { otherTeam, type BallMessage, type StateMessage } from "@krikbuzz/shared";
import { cameraStore, canDraw3d } from "../lib/camera";
import { MATCH } from "../lib/currentMatch";
import { planPlay } from "../lib/ground";
import { nightShare, screenLines, teamColor } from "../lib/match";
import { useStore } from "../lib/store";
import type { StadiumScene } from "../stadium/scene";
import { describe, RUN_IN_AT } from "./Ground";

/**
 * The stadium in 3D. On wide screens it fills the whole page, behind everything else. Its code is large,
 * so it is loaded only here. When it cannot run, `canDraw3d` turns false and the flat ground comes back.
 */
export function Stadium3D(props: { ball: BallMessage; isMoving: boolean; snapshot: StateMessage | null }) {
  const { ball, isMoving, snapshot } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const batter = useRef<HTMLSpanElement>(null);
  const [scene, setScene] = useState<StadiumScene | null>(null);
  const camera = useStore(cameraStore);

  useEffect(() => {
    let started: StadiumScene | null = null;
    let isGone = false;
    const giveUp = () => canDraw3d.set(false);
    import("../stadium/scene")
      .then(async ({ StadiumScene }) => {
        // The boards in the stadium are painted with it.
        await document.fonts.load("italic 900 40px 'Archivo Variable'").catch(() => {});
        if (isGone || !canvas.current) return;
        const [first, second] = MATCH.teams;
        const colors = {
          batting: teamColor(first.id),
          fielding: teamColor(second.id),
          stands: [teamColor(first.id), teamColor(second.id)] as [string, string],
        };
        started = new StadiumScene(canvas.current, colors, window.innerWidth < 1024, giveUp);
        setScene(started);
      })
      .catch(giveUp);
    return () => {
      isGone = true;
      started?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!scene) return;
    const fit = () => {
      const page = canvas.current!.getBoundingClientRect();
      const free = area.current!.getBoundingClientRect();
      const { width, height } = page;
      scene.resize({ width, height, right: page.right - free.right, bottom: page.bottom - free.bottom });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(canvas.current!);
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, [scene]);

  useEffect(() => {
    if (camera !== "flat") scene?.setView(camera);
  }, [scene, camera]);

  useEffect(() => {
    if (!scene) return;
    const fielding = teamColor(otherTeam(ball.battingTeamId).id);
    scene.show(planPlay(ball), RUN_IN_AT, { batting: teamColor(ball.battingTeamId), fielding }, isMoving);
    const { x, y } = scene.batterOnScreen();
    batter.current!.style.translate = `${x}px ${y}px`;
    // A ball that was already there when the page opened must not start again when `isMoving` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, ball.seq]);

  useEffect(() => {
    if (!scene || !snapshot) return;
    scene.setScreen(screenLines(snapshot.state));
    scene.setNight(nightShare(snapshot.state));
  }, [scene, snapshot]);

  /** A drag to the side walks around the ground. A drag up or down still scrolls the page. */
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.buttons > 0) scene?.drag(event.movementX);
    else if (event.pointerType === "mouse") {
      scene?.leanTo(
        (event.clientX / window.innerWidth) * 2 - 1,
        (event.clientY / window.innerHeight) * 2 - 1,
      );
    }
  }

  return (
    <div
      ref={area}
      role="img"
      aria-label={`The ground after ball ${ball.ballNumber}: ${describe(ball)}`}
      className="absolute inset-0 touch-pan-y select-none"
      onPointerMove={onPointerMove}
    >
      <canvas ref={canvas} data-testid="stadium" className="absolute inset-0 size-full lg:fixed lg:-z-10" />
      {/* The effects over the page start from here. */}
      <span
        ref={batter}
        data-part="batter"
        className="pointer-events-none absolute top-0 left-0 size-px lg:fixed"
      />
    </div>
  );
}
