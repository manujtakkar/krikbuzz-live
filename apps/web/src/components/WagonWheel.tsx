import { useEffect, useMemo, useState } from "react";
import { getPlayer, ZONES, type BallMessage, type InningsState } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { planPlay, type Place } from "../lib/ground";

const RADIUS = 76;
/** Straight from above, with the bowler at the bottom, like the live ground. */
const flat = ({ x, z }: Place) => `${(100 + x * RADIUS).toFixed(1)} ${(100 - z * RADIUS).toFixed(1)}`;

/** Every scoring shot of an innings, drawn where the ball went. */
export function WagonWheel(props: { round: number; innings: InningsState; liveBalls: BallMessage[] }) {
  const { round, innings, liveBalls } = props;
  const [batterId, setBatterId] = useState("");
  const balls = useInningsBalls(round, innings.number, liveBalls);
  const shots = useMemo(
    () =>
      balls
        .filter((ball) => ball.batRuns > 0 && ball.shot?.zone && (!batterId || ball.strikerId === batterId))
        // Fours and sixes last, so they lie on top.
        .sort((a, b) => (a.boundary ?? 0) - (b.boundary ?? 0)),
    [balls, batterId],
  );
  const batters = innings.batters.filter((card) => card.runs > 0);
  const byZone = ZONES.map((zone) => {
    const here = shots.filter((ball) => ball.shot!.zone === zone);
    return { zone, runs: here.reduce((sum, ball) => sum + ball.batRuns, 0), shots: here.length };
  }).sort((a, b) => b.runs - a.runs);
  const total = byZone.reduce((sum, { runs }) => sum + runs, 0);

  return (
    <section aria-labelledby="wheel-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="wheel-title" className="text-2xl">
          Where the runs went
        </h2>
        <label className="w-44 text-sm">
          <span className="sr-only">Batter</span>
          <select className="field" value={batterId} onChange={(event) => setBatterId(event.target.value)}>
            <option value="">All batters</option>
            {batters.map((card) => (
              <option key={card.playerId} value={card.playerId}>
                {getPlayer(card.playerId).name}, {card.runs}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center gap-3">
        <svg viewBox="0 0 200 200" role="img" aria-label={describe(byZone, total)} className="w-full">
          <circle cx="100" cy="100" r={RADIUS} fill="#1a5237" stroke="#fff6ea" strokeWidth="1.2" />
          <circle
            cx="100"
            cy="100"
            r={RADIUS * 0.5}
            fill="none"
            stroke="#fff6ea"
            strokeOpacity="0.35"
            strokeDasharray="0.1 5"
            strokeLinecap="round"
          />
          <rect x="96.5" y="77" width="7" height="46" fill="#a98f5c" />
          {shots.map((ball) => (
            <Shot key={ball.seq} ball={ball} />
          ))}
        </svg>
        <table className="numeric w-full text-sm">
          <caption className="sr-only">Runs in each part of the ground</caption>
          <tbody>
            {byZone.map(({ zone, runs, shots: count }) => (
              <tr key={zone} className="border-b border-line/50 last:border-0">
                <th scope="row" className="py-0.5 text-left font-normal text-dust first-letter:uppercase">
                  {zone}
                </th>
                <td className="text-right font-semibold">{runs}</td>
                <td className="w-16 text-right text-xs text-dust">
                  {count} {count === 1 ? "shot" : "shots"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-1 flex gap-4 text-xs text-dust" aria-hidden="true">
        <Key name="1, 2 or 3" stroke="#fff6ea" width={1.2} opacity={0.55} />
        <Key name="Four" stroke="#ffc53d" width={1.8} opacity={1} />
        <Key name="Six, over the rope" stroke="#ffc53d" width={1.8} opacity={1} hasDot />
      </ul>
    </section>
  );
}

function Shot({ ball }: { ball: BallMessage }) {
  const { line } = planPlay(ball);
  const [from, to] = [flat(line[0]!.place), flat(line.at(-1)!.place)];
  const [cx, cy] = to.split(" ");
  return (
    <>
      <path
        d={`M${from}L${to}`}
        stroke={ball.boundary ? "#ffc53d" : "#fff6ea"}
        strokeOpacity={ball.boundary ? 1 : 0.55}
        strokeWidth={ball.boundary ? 1.6 : 1}
        strokeLinecap="round"
      />
      {ball.boundary === 6 && <circle cx={cx} cy={cy} r="2.8" fill="#ffc53d" />}
    </>
  );
}

function Key(props: { name: string; stroke: string; width: number; opacity: number; hasDot?: boolean }) {
  return (
    <li className="flex items-center gap-1.5">
      <svg viewBox="0 0 22 8" className="w-5">
        <path d="M1 4H18" stroke={props.stroke} strokeWidth={props.width} strokeOpacity={props.opacity} />
        {props.hasDot && <circle cx="18" cy="4" r="3" fill={props.stroke} />}
      </svg>
      {props.name}
    </li>
  );
}

function describe(byZone: { zone: string; runs: number }[], total: number): string {
  const best = byZone[0]!;
  if (total === 0) return "Wagon wheel. No runs off the bat yet.";
  return `Wagon wheel. ${best.runs} of ${total} runs off the bat went to ${best.zone}, more than anywhere else.`;
}

/** The innings so far from the server, once, and after that the live balls. */
function useInningsBalls(round: number, innings: number, liveBalls: BallMessage[]): BallMessage[] {
  const [loaded, setLoaded] = useState<{ key: string; balls: BallMessage[] } | null>(null);
  const key = `${round}-${innings}`;
  useEffect(() => {
    let isCurrent = true;
    api
      .inningsBalls(round, innings)
      .then(({ balls }) => isCurrent && setLoaded({ key, balls }))
      .catch(() => {}); // The live balls below are still drawn.
    return () => {
      isCurrent = false;
    };
  }, [key, round, innings]);
  return useMemo(() => {
    const live = liveBalls.filter((ball) => ball.round === round && ball.innings === innings);
    const older = loaded?.key === key ? loaded.balls : [];
    return [...new Map([...older, ...live].map((ball) => [ball.seq, ball])).values()];
  }, [liveBalls, loaded, key, round, innings]);
}
