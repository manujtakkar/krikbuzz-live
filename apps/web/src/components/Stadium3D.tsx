import { useEffect, useRef, useState } from "react";
import { getPlayer, otherTeam, type BallMessage, type StateMessage } from "@krikbuzz/shared";
import { ballProbe, canDraw3d } from "../lib/camera";
import { MATCH } from "../lib/currentMatch";
import { planPlay } from "../lib/ground";
import { atTheCrease, nightShare, screenLines, teamColor } from "../lib/match";
import { listenToTurns, type TheatreMode } from "../lib/theatre";
import type { CameraView, StadiumScene } from "../stadium/scene";
import { describe, RUN_IN_AT } from "./Ground";

const NAME =
  "pointer-events-none absolute top-0 left-0 rounded-full bg-night/75 px-2 py-0.5 text-xs font-semibold whitespace-nowrap opacity-0 transition-opacity duration-200 lg:text-sm";
const BREAKS_STUMPS = new Set(["bowled", "stumped", "runout"]);

/**
 * The stadium in 3D. On wide screens it fills the whole page, behind everything else. Its code is large,
 * so it is loaded only here. When it cannot run, `canDraw3d` turns false and the flat ground comes back.
 */
export function Stadium3D(props: {
  ball: BallMessage;
  isMoving: boolean;
  /** True while an effect over the whole page takes the ball of a six out of the picture. */
  isOnTop?: boolean;
  snapshot: StateMessage | null;
  camera: CameraView;
  /** Null in the page. Over the whole screen, a finger steers the camera instead of the page. */
  mode: TheatreMode | null;
  /** True when the page shows the full screen turned by a quarter, because the phone would not. */
  isTurned: boolean;
  /** True on the pages where the stadium is a picture among other things, also on a wide screen. */
  isBoxed?: boolean;
  isSlowMotion?: boolean;
  /** Names over the striker and the bowler. */
  showsNames?: boolean;
}) {
  const {
    ball,
    isMoving,
    isOnTop = false,
    snapshot,
    camera,
    mode,
    isTurned,
    isBoxed = false,
    isSlowMotion = false,
    showsNames = false,
  } = props;
  const isInside = mode !== null || isBoxed;
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const strikerName = useRef<HTMLSpanElement>(null);
  const bowlerName = useRef<HTMLSpanElement>(null);
  const [scene, setScene] = useState<StadiumScene | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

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
      if (mode) {
        // Without the quarter turn, which a rectangle on the screen would include.
        const { offsetWidth: width, offsetHeight: height } = area.current!;
        // The score lies over the lower edge, so the pitch moves up a little.
        return scene.resize({ width, height, right: 0, bottom: mode === "3d" ? height * 0.3 : 0 });
      }
      const page = canvas.current!.getBoundingClientRect();
      const free = area.current!.getBoundingClientRect();
      const { width, height } = page;
      scene.resize({ width, height, right: page.right - free.right, bottom: page.bottom - free.bottom });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(canvas.current!);
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, [scene, mode, isTurned]);

  useEffect(() => scene?.setView(camera), [scene, camera]);
  useEffect(() => scene?.setSlowMotion(isSlowMotion), [scene, isSlowMotion]);
  useEffect(() => scene?.setMode(mode ?? "3d"), [scene, mode]);
  useEffect(() => {
    if (!scene || !mode || mode === "3d") return;
    return listenToTurns((angles) =>
      scene.turnHead(angles, isTurned ? 90 : (screen.orientation?.angle ?? window.orientation ?? 0)),
    );
  }, [scene, mode, isTurned]);

  useEffect(() => {
    if (!scene) return;
    const fielding = teamColor(otherTeam(ball.battingTeamId).id);
    scene.show(
      planPlay(ball),
      RUN_IN_AT,
      { batting: teamColor(ball.battingTeamId), fielding },
      isMoving,
      BREAKS_STUMPS.has(ball.wicket?.kind ?? ""),
    );
    // A ball that was already there when the page opened must not start again when `isMoving` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, ball.seq]);

  useEffect(() => {
    if (!scene || !showsNames) return;
    const next = snapshot && atTheCrease(snapshot.state, ball);
    const write = (element: HTMLElement | null, id: string | null, at: { x: number; y: number } | null) => {
      if (!element) return;
      element.style.opacity = id && at ? "1" : "0";
      if (!id || !at) return;
      element.textContent = getPlayer(id).shortName;
      element.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
    };
    // On a wide screen the picture is larger than this part of the page. In the full screen both are the same.
    const page = canvas.current!.getBoundingClientRect();
    const free = area.current!.getBoundingClientRect();
    const shift = mode ? { x: 0, y: 0 } : { x: page.x - free.x, y: page.y - free.y };
    scene.setAfterDraw(() => {
      const places = scene.namePlaces();
      const who = places?.isNext ? next : ball;
      const move = (at: { x: number; y: number } | null | undefined) =>
        at ? { x: at.x + shift.x, y: at.y + shift.y } : null;
      write(strikerName.current, who?.strikerId ?? null, move(places?.striker));
      write(bowlerName.current, who?.bowlerId ?? null, move(places?.bowler));
    });
    return () => scene.setAfterDraw(null);
  }, [scene, showsNames, snapshot, ball, mode, isTurned]);

  useEffect(() => scene?.setBallLeaves(isOnTop && ball.boundary === 6), [scene, isOnTop, ball]);
  useEffect(() => {
    if (!scene) return;
    ballProbe.now = () => {
      const { x, y } = scene.ballOnScreen();
      const page = canvas.current!.getBoundingClientRect();
      return { x: page.x + x, y: page.y + y };
    };
    return () => {
      ballProbe.now = null;
    };
  }, [scene]);

  useEffect(() => {
    if (!scene || !snapshot) return;
    scene.setScreen(screenLines(snapshot.state));
    scene.setNight(nightShare(snapshot.state));
  }, [scene, snapshot]);

  useEffect(() => {
    if (!scene || !mode) return;
    const box = area.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      scene.zoom(Math.exp(-event.deltaY * 0.0015));
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [scene, mode]);

  /** A drag to the side walks around the ground. A drag up or down still scrolls the page. */
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const last = fingers.current.get(event.pointerId);
    if (last) {
      const others = [...fingers.current].filter(([id]) => id !== event.pointerId).map(([, at]) => at);
      const now = { x: event.clientX, y: event.clientY };
      fingers.current.set(event.pointerId, now);
      const [other] = others;
      if (other) {
        const gap = (at: { x: number; y: number }) =>
          Math.max(20, Math.hypot(at.x - other.x, at.y - other.y));
        return scene?.zoom(gap(now) / gap(last));
      }
      const [x, y] = [now.x - last.x, now.y - last.y];
      if (isTurned) scene?.drag(y, -x);
      else scene?.drag(x, y);
    } else if (event.pointerType === "mouse") {
      scene?.leanTo(
        (event.clientX / window.innerWidth) * 2 - 1,
        (event.clientY / window.innerHeight) * 2 - 1,
      );
    }
  }
  const letGo = (event: React.PointerEvent) => void fingers.current.delete(event.pointerId);

  return (
    <div
      ref={area}
      role="img"
      aria-label={`The ground after ball ${ball.ballNumber}: ${describe(ball)}`}
      className={`absolute inset-0 select-none ${mode ? "touch-none" : "touch-pan-y"}`}
      onPointerDown={(event) => {
        fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onLostPointerCapture={letGo}
    >
      <canvas
        ref={canvas}
        data-testid="stadium"
        className={`absolute inset-0 size-full ${isInside ? "" : "lg:fixed lg:-z-10"}`}
      />
      {showsNames && (
        <>
          <span ref={strikerName} aria-hidden="true" className={NAME} />
          <span ref={bowlerName} aria-hidden="true" className={NAME} />
        </>
      )}
    </div>
  );
}
