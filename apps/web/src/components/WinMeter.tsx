import { getTeam, otherTeam, realWinChance, winChance, type MatchState } from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import { teamColor } from "../lib/match";

/** Worked out on this device from the score alone, so it moves with the ball and costs the server nothing. */
export function WinMeter({ state }: { state: MatchState }) {
  const first = getTeam(state.innings[0]!.battingTeamId);
  const second = otherTeam(first.id);
  // Only a finished match is certain, so an open one never shows 0 or 100.
  const share = Math.round((MATCH.record ? realWinChance(state) : winChance(state)) * 100);
  const percent = state.result ? share : Math.min(99, Math.max(1, share));
  return (
    <div
      role="img"
      aria-label={`Win chance, an estimate: ${first.name} ${percent} percent, ${second.name} ${100 - percent} percent`}
      title="An estimate from the score, the wickets and the balls left"
      className="numeric mt-1 flex items-center gap-2 text-xs whitespace-nowrap text-dust lg:mt-2 lg:text-sm"
    >
      <span>Win chance</span>
      <span>
        {first.code} <b className="font-semibold text-chalk">{percent}%</b>
      </span>
      <div className="flex h-2 min-w-0 flex-1 gap-0.5 overflow-hidden rounded-full">
        <div
          className="transition-[width] duration-500"
          style={{ width: `${percent}%`, background: teamColor(first.id) }}
        />
        <div className="flex-1" style={{ background: teamColor(second.id) }} />
      </div>
      <span>
        <b className="font-semibold text-chalk">{100 - percent}%</b> {second.code}
      </span>
    </div>
  );
}
