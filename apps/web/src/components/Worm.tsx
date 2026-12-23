import { useState } from "react";
import { formatOvers, getTeam, OVERS_PER_INNINGS, type InningsState } from "@krikbuzz/shared";
import { teamColor } from "../lib/match";

const WIDTH = 360;
const HEIGHT = 190;
const PLOT = { left: 26, right: 352, top: 8, bottom: 168 };
const x = (over: number) => PLOT.left + (over / OVERS_PER_INNINGS) * (PLOT.right - PLOT.left);

/** Runs after each over, starting from 0. The last point is the score right now. */
const totals = (innings: InningsState) =>
  innings.overs.reduce<{ over: number; runs: number }[]>(
    (points, { over, runs, legalBalls }) => [
      ...points,
      { over: over - 1 + legalBalls / 6, runs: points.at(-1)!.runs + runs },
    ],
    [{ over: 0, runs: 0 }],
  );

/** Both innings, over by over. The line that climbs faster is winning. */
export function Worm({ all }: { all: InningsState[] }) {
  const [chosenOver, setChosenOver] = useState<number | null>(null);
  const top = Math.max(100, Math.ceil(Math.max(...all.map((innings) => innings.runs + 8)) / 50) * 50);
  const y = (runs: number) => PLOT.bottom - (runs / top) * (PLOT.bottom - PLOT.top);
  const grid = Array.from({ length: top / 50 + 1 }, (_, index) => index * 50);

  function pointAt(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const plotX = ((event.clientX - box.left) / box.width) * WIDTH;
    const over = Math.round(((plotX - PLOT.left) / (PLOT.right - PLOT.left)) * OVERS_PER_INNINGS);
    setChosenOver(Math.min(OVERS_PER_INNINGS, Math.max(1, over)));
  }
  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setChosenOver((over) => Math.min(OVERS_PER_INNINGS, Math.max(1, (over ?? 0) + step)));
  }

  return (
    <section aria-labelledby="worm-title">
      <h2 id="worm-title" className="text-2xl">
        Runs over by over
      </h2>
      <ul className="numeric mt-1 flex flex-wrap gap-x-4 text-sm">
        {all.map((innings) => (
          <li key={innings.number} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-0.5 w-4 rounded-full"
              style={{ background: teamColor(innings.battingTeamId) }}
            />
            {getTeam(innings.battingTeamId).name}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Runs by over. ${all.map(describe).join(". ")}. Use the left and right arrow keys to read each over.`}
        tabIndex={0}
        className="numeric mt-1 block w-full touch-pan-y"
        onPointerMove={pointAt}
        onPointerDown={pointAt}
        onPointerLeave={() => setChosenOver(null)}
        onBlur={() => setChosenOver(null)}
        onKeyDown={onKeyDown}
      >
        {grid.map((runs) => (
          <g key={runs}>
            <path d={`M${PLOT.left} ${y(runs)}H${PLOT.right}`} stroke="#5f3b68" strokeOpacity="0.6" />
            <text x={PLOT.left - 5} y={y(runs) + 3.5} textAnchor="end" fontSize="10" fill="#d3bcd2">
              {runs}
            </text>
          </g>
        ))}
        {[5, 10, 15, 20].map((over) => (
          <text
            key={over}
            x={x(over)}
            y={PLOT.bottom + 14}
            textAnchor={over === 20 ? "end" : "middle"}
            fontSize="10"
            fill="#d3bcd2"
          >
            {over === 5 ? "Over 5" : over}
          </text>
        ))}
        {chosenOver && (
          <path d={`M${x(chosenOver)} ${PLOT.top}V${PLOT.bottom}`} stroke="#d3bcd2" strokeWidth="1" />
        )}
        {all.map((innings) => (
          <Line key={innings.number} innings={innings} y={y} />
        ))}
      </svg>
      <p role="status" className="numeric min-h-6 text-sm">
        {chosenOver ? (
          <>
            After over {chosenOver}:{" "}
            {all
              .map((innings) => `${getTeam(innings.battingTeamId).code} ${scoreAfter(innings, chosenOver)}`)
              .join(", ")}
          </>
        ) : (
          <span className="text-dust">Touch the chart to compare any over. A dot is a wicket.</span>
        )}
      </p>
      <details className="text-sm">
        <summary className="min-h-8 cursor-pointer text-dust">Show the numbers as a table</summary>
        <OverTable all={all} />
      </details>
    </section>
  );
}

function Line({ innings, y }: { innings: InningsState; y(runs: number): number }) {
  const points = totals(innings);
  const color = teamColor(innings.battingTeamId);
  return (
    <g>
      <path
        d={`M${points.map(({ over, runs }) => `${x(over).toFixed(1)} ${y(runs).toFixed(1)}`).join("L")}`}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {innings.fallOfWickets.map(({ wicket, runs, legalBalls }) => (
        <circle
          key={wicket}
          cx={x(legalBalls / 6)}
          cy={y(runs)}
          r="4"
          fill={color}
          stroke="var(--color-night)"
          strokeWidth="2"
        />
      ))}
    </g>
  );
}

const describe = (innings: InningsState) =>
  `${getTeam(innings.battingTeamId).name}: ${innings.runs} for ${innings.wickets} in ${formatOvers(innings.legalBalls)} overs`;

/** Such as "56/2", or a dash for an over that has not been bowled. */
function scoreAfter(innings: InningsState, over: number): string {
  const bowled = innings.overs.filter((each) => each.over <= over);
  if (bowled.at(-1)?.over !== over) return "–";
  const sum = (key: "runs" | "wickets") => bowled.reduce((total, each) => total + each[key], 0);
  return `${sum("runs")}/${sum("wickets")}`;
}

function OverTable({ all }: { all: InningsState[] }) {
  const lastOver = Math.max(...all.map((innings) => innings.overs.length));
  return (
    <table className="numeric w-full text-right">
      <thead className="text-dust">
        <tr>
          <th scope="col" className="py-1 text-left font-medium">
            After over
          </th>
          {all.map((innings) => (
            <th key={innings.number} scope="col" className="font-medium">
              {getTeam(innings.battingTeamId).code}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: lastOver }, (_, index) => index + 1).map((over) => (
          <tr key={over} className="border-t border-line/60">
            <th scope="row" className="py-1 text-left font-normal">
              {over}
            </th>
            {all.map((innings) => (
              <td key={innings.number}>{scoreAfter(innings, over)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
