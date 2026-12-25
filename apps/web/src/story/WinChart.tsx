import { useEffect, useMemo, useState } from "react";
import { chanceIn, shortNameOf, type Scene, type Team } from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import { teamColor } from "../lib/match";

const VIEW = { width: 400, height: 150 };
const TOP = 10;
const BOTTOM = 128;
/** A match that is still being played leaves room for the balls to come. */
const USUAL_LENGTH = 246;
/** While a finger moves along the line, the stadium waits until it rests. */
const REST_MS = 180;

const yOf = (chance: number) => BOTTOM - chance * (BOTTOM - TOP);

/**
 * The win chance after every ball. A finger, a mouse or the arrow keys choose a ball on it, because under
 * the picture lies a normal slider. With a changed ball, an arrow shows where the chance would have gone.
 */
export function WinChart(props: {
  scenes: Scene[];
  picked: Scene;
  team: Team;
  /** The chance of this team with the changed ball, or null. */
  changed: number | null;
  onPick(scene: Scene): void;
}) {
  const { scenes, picked, team, changed, onPick } = props;
  const isFirst = scenes[0]!.before.innings[0]!.battingTeamId === team.id;
  const length = scenes.at(-1)!.after.result ? scenes.length : Math.max(scenes.length, USUAL_LENGTH);
  const xOf = (index: number) => (index / Math.max(1, length - 1)) * VIEW.width;
  const points = useMemo(
    () =>
      scenes.map((scene) => {
        const chance = chanceIn(MATCH.id, scene.after);
        return isFirst ? chance : 1 - chance;
      }),
    [scenes, isFirst],
  );
  const pickedIndex = scenes.indexOf(picked);
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => {
      onPick(scenes[draft]!);
      setDraft(null);
    }, REST_MS);
    return () => clearTimeout(timer);
    // `onPick` is a new function on every render, and only the last place of the finger counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const index = draft ?? pickedIndex;
  const { ball } = scenes[index]!;
  const chance = points[index]!;
  const line = points.map((each, at) => `${xOf(at).toFixed(1)} ${yOf(each).toFixed(1)}`).join("L");
  const color = teamColor(team.id);
  const secondStarts = scenes.findIndex((scene) => scene.ball.innings === 2);
  const words = `${ball.ballNumber}, ${ball.playerOut ? `${shortNameOf(ball.playerOut)} is out` : `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`}`;
  const [x, y] = [xOf(index), yOf(chance)];
  return (
    <div className="mt-2">
      <p className="numeric flex justify-between gap-3 text-sm text-dust">
        <span>{team.name}&rsquo;s win chance</span>
        <span className="text-chalk">
          {words}: <b className="font-semibold">{Math.round(chance * 100)}%</b>
        </span>
      </p>
      <div className="relative mt-1 rounded-xl focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-lamp">
        <svg
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          className="block w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="chance" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.45" />
              <stop offset="1" stopColor={color} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1="0" x2={VIEW.width} y1={yOf(0.5)} y2={yOf(0.5)} stroke="#4b4f80" strokeDasharray="4 5" />
          {secondStarts > 0 && (
            <line x1={xOf(secondStarts)} x2={xOf(secondStarts)} y1={TOP} y2={BOTTOM} stroke="#4b4f80" />
          )}
          <path
            d={`M0 ${BOTTOM}L${line}L${xOf(points.length - 1).toFixed(1)} ${BOTTOM}Z`}
            fill="url(#chance)"
          />
          <path d={`M${line}`} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
          {scenes.map((scene, at) =>
            scene.ball.wicket ? (
              <circle
                key={scene.ball.seq}
                cx={xOf(at)}
                cy={yOf(points[at]!)}
                r="3.6"
                fill="#ff4d7e"
                stroke="#0d0e1f"
                strokeWidth="1.5"
              />
            ) : null,
          )}
          <line x1={x} x2={x} y1={TOP} y2={BOTTOM} stroke="#fff6ea" strokeOpacity="0.5" />
          {changed !== null && draft === null && (
            <g stroke="#ffc53d" strokeWidth="3" strokeLinecap="round">
              <line x1={x} x2={x} y1={y} y2={yOf(changed)} />
              <circle cx={x} cy={yOf(changed)} r="6.5" fill="#ffc53d" stroke="#0d0e1f" strokeWidth="2" />
            </g>
          )}
          <circle cx={x} cy={y} r="5.5" fill="#fff6ea" stroke="#0d0e1f" strokeWidth="2" />
          <g fill="#b5b8da" fontSize="12">
            <text x="0" y={VIEW.height - 4}>
              First innings
            </text>
            {secondStarts > 0 && (
              <text x={xOf(secondStarts) + 5} y={VIEW.height - 4}>
                Second innings
              </text>
            )}
          </g>
        </svg>
        <input
          type="range"
          aria-label="Choose a ball"
          aria-valuetext={`${words}, ${team.name} ${Math.round(chance * 100)} percent`}
          min={0}
          max={scenes.length - 1}
          value={index}
          onChange={(event) => setDraft(Number(event.target.value))}
          className="absolute inset-y-0 left-0 h-full cursor-pointer touch-pan-y opacity-0"
          style={{ width: `${(scenes.length / length) * 100}%` }}
        />
      </div>
    </div>
  );
}
