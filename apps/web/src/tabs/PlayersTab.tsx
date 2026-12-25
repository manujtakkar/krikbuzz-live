import { useEffect, useState } from "react";
import {
  getPlayer,
  getTeam,
  type PlayerSeason,
  type Season,
  type StateMessage,
  type TeamSeason,
} from "@krikbuzz/shared";
import { NoMatchYet } from "../components/Notice";
import { PlayerCard, type PlayerView } from "../components/PlayerCard";
import { api } from "../lib/api";
import { MATCH } from "../lib/currentMatch";
import { teamColor } from "../lib/match";
import type { FeedView } from "../lib/matchFeed";

/** Who leads the season, how the teams stand, and a card for every player. */
export function PlayersTab({ view }: { view: FeedView }) {
  const { snapshot } = view.feed;
  const [season, setSeason] = useState<Season | null>(null);
  const [teamId, setTeamId] = useState(MATCH.teams[1].id); // India, in every match.
  const round = snapshot?.round;
  // The numbers change only when a match ends. Without them, the cards still show this match.
  useEffect(() => {
    if (round && !MATCH.record) api.season().then(setSeason, () => {});
  }, [round]);

  if (!snapshot) return <NoMatchYet status={view.status} what="player cards" />;
  const team = getTeam(teamId);
  return (
    <div className="grid gap-6">
      {season && season.matches > 0 && <Leaders season={season} />}
      {season && season.table.length > 0 && <Table season={season} />}
      <section aria-labelledby="squad-title">
        <h2 id="squad-title" className="mb-2 text-2xl">
          The squads
        </h2>
        <div role="group" aria-label="Team" className="mb-3 flex gap-2">
          {MATCH.teams.map(({ id, name }) => (
            <button
              key={id}
              aria-pressed={id === teamId}
              onClick={() => setTeamId(id)}
              className="min-h-11 flex-1 rounded-full bg-pitch px-3 text-sm font-bold aria-pressed:text-night"
              style={id === teamId ? { background: teamColor(id) } : undefined}
            >
              {name}
            </button>
          ))}
        </div>
        <ul className="grid grid-cols-2 gap-2.5 min-[420px]:grid-cols-3 sideways:grid-cols-3">
          {team.players.map(({ id }) => (
            <li key={id}>
              <PlayerCard player={viewOf(id, teamId, season, snapshot)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function viewOf(
  playerId: string,
  teamId: string,
  season: Season | null,
  { state }: StateMessage,
): PlayerView {
  const bats = state.innings.flatMap((innings) => innings.batters);
  const bowls = state.innings.flatMap((innings) => innings.bowlers);
  return {
    playerId,
    teamId,
    season: season?.players.find((each) => each.playerId === playerId) ?? null,
    bat: bats.find((card) => card.playerId === playerId) ?? null,
    bowl: bowls.find((card) => card.playerId === playerId) ?? null,
  };
}

const RACES = [
  { title: "Most runs", unit: "runs", of: (player: PlayerSeason) => player.batting.runs },
  { title: "Most wickets", unit: "wickets", of: (player: PlayerSeason) => player.bowling.wickets },
  { title: "Most sixes", unit: "sixes", of: (player: PlayerSeason) => player.batting.sixes },
];

function Leaders({ season }: { season: Season }) {
  return (
    <section aria-labelledby="race-title">
      <h2 id="race-title" className="text-2xl">
        Leaders here
      </h2>
      <p className="mb-3 text-sm text-dust">
        From the last {season.matches === 1 ? "simulated match" : `${season.matches} simulated matches`}, not
        their real figures. Those are in{" "}
        <a href="/stats" className="text-chalk underline underline-offset-2">
          Stats
        </a>
        .
      </p>
      <div className="grid gap-4">
        {RACES.map(({ title, unit, of }) => {
          const best = [...season.players].sort((a, b) => of(b) - of(a)).slice(0, 3);
          const most = Math.max(1, of(best[0]!));
          return (
            <div key={title}>
              <h3 className="mb-1.5 text-base">{title}</h3>
              <ol className="grid gap-1">
                {best.map((player, index) => (
                  <li
                    key={player.playerId}
                    className={`relative flex items-center justify-between overflow-hidden rounded-xl bg-pitch px-3 ${index === 0 ? "min-h-14" : "min-h-9 text-sm"}`}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 opacity-30"
                      style={{ width: `${(of(player) / most) * 100}%`, background: teamColor(player.teamId) }}
                    />
                    <span className={`relative truncate ${index === 0 ? "loud text-xl" : "font-medium"}`}>
                      {getPlayer(player.playerId).name}
                    </span>
                    <span className="numeric relative shrink-0">
                      <b className={index === 0 ? "loud text-3xl text-lamp" : "font-bold"}>{of(player)}</b>
                      <span className="sr-only"> {unit}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const RESULT = { W: "Won", L: "Lost", T: "Tied" } as Record<string, string>;

function Table({ season }: { season: Season }) {
  return (
    <section aria-labelledby="table-title">
      <h2 id="table-title" className="mb-2 text-2xl">
        League table
      </h2>
      <table className="numeric w-full text-sm">
        <thead className="text-dust">
          <tr>
            <th scope="col" className="pb-1 text-left font-medium">
              Team
            </th>
            {["Won", "Lost", "Net rate", "Points"].map((name) => (
              <th key={name} scope="col" className="px-1 pb-1 text-right font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {season.table.map((team) => (
            <TableRow key={team.teamId} team={team} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function TableRow({ team }: { team: TeamSeason }) {
  const { name } = getTeam(team.teamId);
  return (
    <tr className="border-t border-line/60">
      <th scope="row" className="py-2.5 text-left font-semibold">
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-8 w-1.5 -skew-x-12 rounded-sm"
            style={{ background: teamColor(team.teamId) }}
          />
          <span>
            {name}
            <span
              className="mt-0.5 flex gap-1"
              role="img"
              aria-label={`Last matches: ${team.form.map((each) => RESULT[each]).join(", ")}`}
            >
              {team.form.map((each, index) => (
                <span
                  key={index}
                  className={`grid size-4 place-items-center rounded-full text-[0.6rem] font-bold ${each === "W" ? "bg-chalk text-night" : "bg-board text-chalk"}`}
                >
                  {each}
                </span>
              ))}
            </span>
          </span>
        </span>
      </th>
      <td className="px-1 text-right">{team.won}</td>
      <td className="px-1 text-right">{team.lost}</td>
      <td className="px-1 text-right">
        {team.netRunRate > 0 ? "+" : ""}
        {team.netRunRate.toFixed(2)}
      </td>
      <td className="loud px-1 text-right text-xl text-lamp">{team.points}</td>
    </tr>
  );
}
