import { useState } from "react";
import {
  formatOvers,
  getPlayer,
  runRate,
  strikeRate,
  type BatterCard,
  type BowlerCard,
  type PlayerSeason,
} from "@krikbuzz/shared";
import { teamColor } from "../lib/match";

export interface PlayerView {
  playerId: string;
  teamId: string;
  /** Null in a real match, which has no season here. */
  season: PlayerSeason | null;
  bat: BatterCard | null;
  bowl: BowlerCard | null;
}

const ROLE = { batter: "Batter", keeper: "Wicketkeeper", allrounder: "All-rounder", bowler: "Bowler" };

/** A trading card. A tap turns it over, from the shirt to the numbers. */
export function PlayerCard({ player }: { player: PlayerView }) {
  const [isTurned, setIsTurned] = useState(false);
  const { name, shortName, role } = getPlayer(player.playerId);
  const color = teamColor(player.teamId);
  const shirt = Number(player.playerId.split("-").at(-1));
  return (
    <button
      aria-expanded={isTurned}
      onClick={() => setIsTurned(!isTurned)}
      onPointerMove={tilt}
      onPointerLeave={(event) => event.currentTarget.style.removeProperty("transform")}
      className="relative block aspect-[5/7] w-full overflow-hidden rounded-2xl text-left transition-transform duration-200 will-change-transform"
      style={{ background: isTurned ? "var(--color-board-dark)" : color }}
    >
      <span key={String(isTurned)} className="turn-over flex size-full flex-col">
        {isTurned ? (
          <Numbers player={player} color={color} name={name} />
        ) : (
          <>
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-[repeating-linear-gradient(115deg,transparent_0_22px,#160b1f14_22px_44px)]"
            />
            <Shirt number={shirt} color={color} />
            <span className="relative mt-auto bg-night px-2.5 pt-2 pb-2.5">
              <span
                className={`loud block truncate leading-tight ${shortName.length > 11 ? "text-sm/[1.4rem] [font-stretch:100%]" : "text-lg"}`}
              >
                {shortName}
              </span>
              <span className="block truncate text-xs text-dust">{role ? ROLE[role] : name}</span>
              <Headline player={player} />
            </span>
          </>
        )}
      </span>
    </button>
  );
}

/** The card leans towards the mouse, like a real one in the hand. */
function tilt(event: React.PointerEvent<HTMLButtonElement>) {
  if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { x, y, width, height } = event.currentTarget.getBoundingClientRect();
  const [across, down] = [(event.clientX - x) / width - 0.5, (event.clientY - y) / height - 0.5];
  event.currentTarget.style.transform = `perspective(600px) rotateX(${-down * 14}deg) rotateY(${across * 18}deg) scale(1.03)`;
}

function Shirt({ number, color }: { number: number; color: string }) {
  return (
    <svg viewBox="0 0 120 112" className="absolute inset-x-0 top-1 w-full" aria-hidden="true">
      <path d="M42 14Q60 26 78 14L104 27 114 60 96 66 93 52V130H27V52L24 66 6 60 16 27Z" fill="#0d0e1f" />
      <path d="M42 14Q60 26 78 14L74 10Q60 19 46 10Z" fill="#fff6ea" />
      <path d="M93 52V130H84V30ZM16 27 6 60 13 62.500 25 24Z" fill="#1f224a" />
      <path d="M8.500 52 26 58 24 66 6 60ZM111.500 52 94 58 96 66 114 60Z" fill={color} />
      <text
        x="59"
        y="84"
        textAnchor="middle"
        fontSize="52"
        fill={color}
        className="font-board font-black italic"
        letterSpacing="-3"
      >
        {number}
      </text>
    </svg>
  );
}

/** The one number that says the most about this player. */
function Headline({ player: { season, bat, bowl } }: { player: PlayerView }) {
  const runs = season ? season.batting.runs : (bat?.runs ?? 0);
  const wickets = season ? season.bowling.wickets : (bowl?.wickets ?? 0);
  // A wicket is worth about as much as 25 runs.
  const isBowler = wickets * 25 > runs;
  return (
    <span className="numeric mt-1 block text-sm font-semibold text-lamp">
      {isBowler
        ? `${wickets} ${wickets === 1 ? "wicket" : "wickets"}`
        : `${runs} ${runs === 1 ? "run" : "runs"}`}
    </span>
  );
}

function Numbers({ player, color, name }: { player: PlayerView; color: string; name: string }) {
  const { season, bat, bowl } = player;
  const batting = season?.batting;
  const bowling = season?.bowling;
  const rows: [string, string | number][] = [];
  if (batting && batting.innings > 0) {
    rows.push(["Runs", batting.runs], ["Highest", batting.highest]);
    rows.push(["Average", batting.outs ? (batting.runs / batting.outs).toFixed(1) : "–"]);
    rows.push(["Strike rate", strikeRate(batting.runs, batting.balls).toFixed(1)], ["Sixes", batting.sixes]);
  }
  if (bowling && bowling.legalBalls > 0) {
    rows.push(
      ["Wickets", bowling.wickets],
      ["Economy", runRate(bowling.runs, bowling.legalBalls).toFixed(2)],
    );
  }
  if (bat && bat.status !== "yet_to_bat") rows.push(["This match", `${bat.runs} (${bat.balls})`]);
  if (bowl) rows.push(["Bowling now", `${bowl.wickets}/${bowl.runs} (${formatOvers(bowl.legalBalls)})`]);
  return (
    <span className="numeric flex size-full flex-col px-2.5 py-2.5">
      <span className="loud mb-1 text-sm leading-tight" style={{ color }}>
        {name}
      </span>
      {rows.length === 0 && <span className="text-sm text-dust">Has not batted or bowled yet.</span>}
      {rows.map(([label, value]) => (
        <span key={label} className="flex justify-between gap-1 text-xs leading-[1.65]">
          <span className="truncate text-dust">{label}</span>
          <b className="shrink-0 font-bold">{value}</b>
        </span>
      ))}
    </span>
  );
}
