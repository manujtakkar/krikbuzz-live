import { useLayoutEffect, useMemo, useRef } from "react";
import { otherTeam, type BallMessage } from "@krikbuzz/shared";
import {
  BAT,
  BATTER,
  BOWLER,
  FIELDERS,
  followFlat,
  GLASS_BEFORE_END,
  HIT_AT,
  KEEPER,
  movesOf,
  PARTNER,
  pathThrough,
  PITCH_END,
  planPlay,
  project,
  shareDrawn,
  SHOUTS,
  VIEW,
  type Place,
  type Play,
} from "../lib/ground";
import { MATCH } from "../lib/currentMatch";
import { languageStore } from "../lib/language";
import { teamColor } from "../lib/match";
import { useStore } from "../lib/store";
import { BOARDS, FrontRow, GroundScenery, ROPE } from "./GroundScenery";

/**
 * The live ground. Every movement comes from the stored ball: its stroke, its direction and its runs.
 * `isMoving` is false for the first ball shown, while catching up, and for people who asked their
 * device for less motion. Then the picture simply shows how the ball ended.
 */
export function Ground({
  ball,
  isMoving,
  isOnTop,
  children,
}: {
  ball: BallMessage;
  isMoving: boolean;
  /** True while an effect over the whole page shows the big moment of this ball. */
  isOnTop: boolean;
  children?: React.ReactNode;
}) {
  const play = useMemo(() => planPlay(ball), [ball]);
  const camera = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    if (!isMoving || !camera.current) return;
    const shots = followFlat(play, RUN_IN_AT);
    const duration = shots.at(-1)!.at;
    const animation = camera.current.animate(
      shots.map(({ at, ...shot }) => ({ offset: at / duration, transform: toView(shot) })),
      { duration, fill: "both" },
    );
    return () => animation.cancel();
  }, [play, isMoving]);
  return (
    <svg
      viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
      role="img"
      aria-label={`The ground after ball ${ball.ballNumber}: ${describe(ball)}`}
      // Two names for one cheer, because a browser does not restart an animation that keeps its name.
      className={`block size-full overflow-visible ${isMoving && play.moment ? `cheer-${ball.seq % 2}` : ""}`}
      style={{ "--moment": `${isMoving ? play.endsAt - 120 : 0}ms` } as React.CSSProperties}
    >
      <g ref={camera}>
        <GroundScenery />
        <g key={ball.seq}>
          <Boards moment={play.moment} />
          <Action
            ball={ball}
            play={play}
            isMoving={isMoving}
            leavesGround={isOnTop && play.moment === "six"}
          />
        </g>
      </g>
      {children}
      {play.moment && !isOnTop && <Shout key={ball.seq} moment={play.moment} isMoving={isMoving} />}
      <FrontRow />
    </svg>
  );
}

export function describe(ball: BallMessage): string {
  if (ball.wicket) return `${ball.playerOut} is out`;
  // In a real match the direction is our drawing, so nobody is told that it is a fact.
  const where = ball.shot?.zone && !MATCH.record ? `, ${ball.shot.zone}` : "";
  return `${ball.batter}, ${ball.runs} ${ball.runs === 1 ? "run" : "runs"}${where}`;
}

/** The boards along the far side of the rope. They light up when the ball gets there. */
function Boards({ moment }: { moment: Play["moment"] }) {
  const text = moment ? `${SHOUTS.en[moment]}     `.repeat(16) : "KRIKBUZZ LIVE        ".repeat(7);
  return (
    <g aria-hidden="true">
      <path d={BOARDS} fill="#0f1126" />
      {moment && <path d={BOARDS} fill={moment === "out" ? "#c4154e" : "#ffc53d"} className="at-moment" />}
      <text
        fontSize="5"
        letterSpacing="0.6"
        textAnchor="middle"
        className={`font-board font-extrabold ${moment ? "at-moment" : ""}`}
        fill={moment === "out" ? "#fff6ea" : moment ? "#0d0e1f" : "#ff9a5c"}
      >
        <textPath href="#board-line" startOffset="50%">
          {text}
        </textPath>
      </text>
    </g>
  );
}

/** Everything that moves for one ball. It is replaced as a whole when the next ball arrives. */
function Action(props: { ball: BallMessage; play: Play; isMoving: boolean; leavesGround: boolean }) {
  const { ball, play, isMoving, leavesGround } = props;
  const root = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    if (!isMoving || !root.current) return;
    const animations = animate(root.current, play, leavesGround);
    return () => animations.forEach((animation) => animation.cancel());
  }, [play, isMoving, leavesGround]);

  const batting = teamColor(ball.battingTeamId);
  const fielding = teamColor(otherTeam(ball.battingTeamId).id);
  const end = play.steps.at(-1)!.place;
  const isOut = ball.wicket !== null;
  // Without a recorded direction, or when it flies out of the picture, it is seen only on its way to the bat.
  const opacity = play.isTracked && !leavesGround ? 1 : 0;
  return (
    <g ref={root}>
      {!play.isTracked && play.moment && play.moment !== "out" && (
        <path
          data-part="ring"
          d={ROPE}
          fill="none"
          stroke="#ffc53d"
          strokeWidth="3"
          style={{ transform: `scale(${RING[play.moment]})`, transformOrigin: RING_ORIGIN }}
        />
      )}
      {play.line.length > 0 && (
        <path
          data-part="line"
          d={pathThrough(play.line.map((step) => step.place))}
          pathLength={1}
          strokeDasharray="1 1"
          fill="none"
          strokeLinecap="round"
          strokeWidth={play.moment ? 2.4 : 1.6}
          stroke={isOut ? "#ff7a9f" : play.moment ? "#ffc53d" : "#fff6ea"}
          strokeOpacity={play.moment ? 0.95 : 0.6}
        />
      )}
      {FIELDERS.map(({ zone, home }) => (
        <Person
          key={zone}
          part={zone === play.fielder ? "fielder" : undefined}
          at={zone === play.fielder ? { ...end, h: 0 } : home}
          color={fielding}
        />
      ))}
      <Person at={KEEPER} color={fielding} />
      <Stumps z={PITCH_END} isHit={isOut} />
      <Person part="batter" at={BATTER} color={batting} hasBat />
      <Person part="partner" at={PARTNER} color={batting} hasBat />
      <Stumps z={-PITCH_END} />
      <Person part="bowler" at={BOWLER} color={fielding} />
      <ellipse
        data-part="shadow"
        rx="3"
        ry="1.4"
        fill="#04100b"
        fillOpacity="0.5"
        style={{ opacity, transform: toTransform({ ...end, h: 0 }) }}
      />
      <circle
        data-part="ball"
        r="3.1"
        fill="#ffffff"
        stroke="#04100b"
        strokeWidth="0.7"
        style={{ opacity, transform: toTransform(end) }}
      />
    </g>
  );
}

/** Moves the picture so that this point is in the middle, but never past its own edge. */
function toView({ zoom, x, y }: { zoom: number; x: number; y: number }): string {
  const within = (point: number, size: number) =>
    Math.min(0, Math.max(size - zoom * size, size / 2 - zoom * point));
  return `translate(${within(x, VIEW.width).toFixed(1)}px, ${within(y, VIEW.height).toFixed(1)}px) scale(${zoom.toFixed(3)})`;
}

/** How far a ring spreads from the bat when a boundary has no recorded direction: to the rope, or over it. */
const RING = { four: 1, six: 1.14 };
const RING_ORIGIN = `${project(BAT).x}px ${project(BAT).y}px`;

/** When the bowler runs in again, so that they arrive as the next ball is due. Real matches go slower. */
export const RUN_IN_AT = MATCH.record ? 4_600 : 1_800;

const toTransform = (place: Place) => {
  const { x, y, scale } = project(place);
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(scale / 175).toFixed(3)})`;
};

function Person({ at, color, part, hasBat }: { at: Place; color: string; part?: string; hasBat?: boolean }) {
  return (
    <g data-part={part} style={{ transform: toTransform(at) }}>
      <ellipse rx="4.4" ry="1.7" fill="#04100b" fillOpacity="0.4" />
      {hasBat && <path d="M3 -6L5.4 -0.6" stroke="#e9d6a4" strokeWidth="1.7" strokeLinecap="round" />}
      <path d="M0 -1.4V-7.4" stroke={color} strokeWidth="4.4" strokeLinecap="round" />
      <circle cy="-12.2" r="2.1" fill="#f0cfa6" />
    </g>
  );
}

function Stumps({ z, isHit = false }: { z: number; isHit?: boolean }) {
  return (
    <path
      d="M-2 0V-7M0 0V-7M2 0V-7"
      stroke={isHit ? "#ff7a9f" : "#fff0d0"}
      strokeWidth="1"
      style={{ transform: toTransform({ x: 0, z, h: 0 }) }}
    />
  );
}

/** Starts all movement with the browser's own animation engine, so React has nothing to do per frame. */
function animate(root: SVGGElement, play: Play, leavesGround: boolean): Animation[] {
  const { line, endsAt } = play;
  const steps = leavesGround
    ? play.steps.filter(({ at }) => at <= play.endsAt - GLASS_BEFORE_END - 200)
    : play.steps;
  const move = (part: string, duration: number, places: { at: number; place: Place }[]) =>
    root.querySelector(`[data-part="${part}"]`)?.animate(
      places.map(({ at, place }) => ({ offset: at / duration, transform: toTransform(place), opacity: 1 })),
      { duration, fill: "backwards" },
    );

  const animations = [
    move("ball", steps.at(-1)!.at, steps),
    move(
      "shadow",
      steps.at(-1)!.at,
      steps.map(({ at, place }) => ({ at, place: { ...place, h: 0 } })),
    ),
    root
      .querySelector('[data-part="ring"]')
      ?.animate(
        { transform: ["scale(0)", `scale(${play.moment === "six" ? RING.six : RING.four})`] },
        { delay: HIT_AT, duration: endsAt - HIT_AT, easing: "ease-out", fill: "backwards" },
      ),
  ];
  for (const [part, places] of Object.entries(movesOf(play, RUN_IN_AT))) {
    if (places.length > 0) animations.push(move(part, places.at(-1)!.at, places));
  }
  if (line.length > 0) {
    const shares = shareDrawn(line);
    const drawn = line.map((step, index) => ({
      offset: step.at / endsAt,
      strokeDashoffset: 1 - shares[index]!,
    }));
    animations.push(
      root
        .querySelector('[data-part="line"]')
        ?.animate([{ offset: 0, strokeDashoffset: 1 }, ...drawn], { duration: endsAt, fill: "backwards" }),
    );
  }
  return animations.filter((animation) => animation !== undefined);
}

function Shout({ moment, isMoving }: { moment: NonNullable<Play["moment"]>; isMoving: boolean }) {
  const language = useStore(languageStore);
  return (
    <text
      x={VIEW.width / 2}
      y={VIEW.height - 30}
      textAnchor="middle"
      className={`font-board font-extrabold ${isMoving ? "shout" : ""}`}
      fontSize="46"
      fill={moment === "out" ? "#ff7a9f" : "#ffc53d"}
      stroke="#0d0e1f"
      strokeWidth="5"
      paintOrder="stroke"
      aria-hidden="true"
    >
      {SHOUTS[language][moment]}
    </text>
  );
}
