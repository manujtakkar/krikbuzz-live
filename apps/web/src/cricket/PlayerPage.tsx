import { useState } from "react";
import { battingAverage, economyRate, type PlayerPage as Player, type PlayerRecord } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { Await, Choice, colorOf, dayText, Empty, GameCard, PageTitle, RankList, Section } from "./parts";
import { Link, useLoad } from "./router";
import { SearchBox } from "./SearchPage";
import { leaderRows } from "./StatsPage";

export function PlayerPage({ id }: { id: string }) {
  const loaded = useLoad(`player:${id}`, () => api.player(id));
  return (
    <Await loaded={loaded} what="player" isWholePage>
      {(player) => (
        <>
          <PageTitle
            title={player.name}
            badge={player.team}
            lead={
              <Link href={`/teams/${player.teamId}`} className="underline underline-offset-4">
                {player.team}
              </Link>
            }
          />
          <div className="grid gap-6">
            <Records player={player} />
            <Recent player={player} />
            <Compare key={player.id} player={player} />
          </div>
        </>
      )}
    </Await>
  );
}

type Row = [name: string, value: string | number, isBetter?: 1 | -1];
/** The third value says whether more is better. It decides who leads in a comparison. */
function rowsOf({ matches, batting, bowling }: PlayerRecord): { bat: Row[]; bowl: Row[] } {
  const pace = batting.balls > 0 ? ((batting.runs / batting.balls) * 100).toFixed(1) : "–";
  return {
    bat: [
      ["Matches", matches, 1],
      ["Runs", batting.runs, 1],
      ["Average", battingAverage(batting) ?? "–", 1],
      ["Strike rate", pace, 1],
      ["Highest", `${batting.highest}${batting.isHighestNotOut ? "*" : ""}`, 1],
      ["Fifties", batting.fifties, 1],
      ["Hundreds", batting.hundreds, 1],
      ["Sixes", batting.sixes, 1],
    ],
    bowl: [
      ["Wickets", bowling.wickets, 1],
      ["Economy", economyRate(bowling) ?? "–", -1],
      ["Average", bowling.wickets > 0 ? (bowling.runs / bowling.wickets).toFixed(1) : "–", -1],
      ["Best", bowling.best ?? "–"],
      ["Four wickets or more", bowling.fourWickets, 1],
    ],
  };
}

function Tiles({ rows }: { rows: Row[] }) {
  return (
    <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {rows.map(([name, value], index) => (
        <div key={name} className="flex flex-col-reverse rounded-xl bg-pitch px-3 py-2.5">
          <dt className="text-xs text-dust">{name}</dt>
          <dd className={`loud numeric text-2xl ${index === 1 ? "text-lamp" : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Records({ player }: { player: Player }) {
  const [name, setName] = useState(player.records[0]?.competition ?? "");
  const record = player.records.find((each) => each.competition === name) ?? player.records[0];
  if (!record) return <Empty>No matches yet.</Empty>;
  const { bat, bowl } = rowsOf(record);
  return (
    <div className="grid gap-4">
      {player.records.length > 1 && (
        <Choice
          label="Competition"
          value={record.competition}
          options={player.records.map(({ competition }) => ({ id: competition, name: competition }))}
          onChange={(next) => setName(next)}
        />
      )}
      <Section title="Batting">
        <Tiles rows={bat} />
      </Section>
      {record.bowling.balls > 0 && (
        <Section title="Bowling">
          <Tiles rows={bowl} />
        </Section>
      )}
      <p className="text-sm text-dust">
        Counted from the matches in the Cricsheet archive. It leaves out most matches against Afghanistan and
        some older ones, so official totals and best scores can be higher.
      </p>
    </div>
  );
}

/** Runs and wickets of the last matches. The oldest is on the left, as on every time line. */
function Recent({ player }: { player: Player }) {
  const matches = [...player.recent].reverse();
  const most = Math.max(30, ...matches.map(({ batting }) => batting?.runs ?? 0));
  return (
    <Section title="Recent form" note="Runs in the last matches. A star means not out. Dots are wickets.">
      <ol className="flex h-44 items-end gap-1 rounded-2xl bg-pitch p-3">
        {matches.map((match) => {
          const { batting, bowling } = match;
          const spoken = [
            batting
              ? `${batting.runs}${batting.isOut ? "" : " not out"} off ${batting.balls}`
              : "did not bat",
            bowling ? `${bowling.wickets} for ${bowling.runs} in ${bowling.overs} overs` : "",
          ];
          return (
            <li key={match.gameId} className="h-full min-w-0 flex-1">
              <Link
                href={`/games/${match.gameId}`}
                title={`${dayText(match.date)} v ${match.against}`}
                className="group flex h-full flex-col items-center justify-end gap-1 rounded-lg"
              >
                <span className="sr-only">
                  {dayText(match.date)} against {match.against}: {spoken.filter(Boolean).join(", ")}
                </span>
                <span aria-hidden="true" className="flex min-h-2 flex-wrap justify-center gap-0.5">
                  {Array.from({ length: bowling?.wickets ?? 0 }, (_, index) => (
                    <span key={index} className="size-1.5 rounded-full bg-ball" />
                  ))}
                </span>
                <span aria-hidden="true" className="numeric text-xs font-bold">
                  {batting ? `${batting.runs}${batting.isOut ? "" : "*"}` : "–"}
                </span>
                <span
                  aria-hidden="true"
                  className="w-full max-w-9 rounded-t-md transition-opacity group-hover:opacity-70"
                  style={{
                    height: `${((batting?.runs ?? 0) / most) * 65}%`,
                    minHeight: 3,
                    background: colorOf(player.team),
                  }}
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function Compare({ player }: { player: Player }) {
  const [other, setOther] = useState<string | null>(null);
  return (
    <Section title="Compare" note={other ? undefined : `Put another player next to ${player.name}.`}>
      {other ? (
        <Comparison player={player} otherId={other} onClose={() => setOther(null)} />
      ) : (
        <SearchBox label="Find a player to compare" onPick={({ id }) => setOther(id)} />
      )}
    </Section>
  );
}

function Comparison(props: { player: Player; otherId: string; onClose(): void }) {
  const loaded = useLoad(`player:${props.otherId}`, () => api.player(props.otherId));
  return (
    <Await loaded={loaded} what="other player">
      {(other) => {
        const shared = props.player.records.filter((own) =>
          other.records.some((each) => each.competition === own.competition),
        );
        return (
          <div className="grid gap-4">
            {shared.length === 0 && <Empty>These two have never played in the same competition.</Empty>}
            {shared.map((own) => {
              const [a, b] = [
                rowsOf(own),
                rowsOf(other.records.find((each) => each.competition === own.competition)!),
              ];
              const rows = [...a.bat.map((row, index) => [row, b.bat[index]!] as const)];
              if (
                own.bowling.balls > 0 &&
                other.records.find((each) => each.competition === own.competition)!.bowling.balls > 0
              )
                rows.push(
                  ...a.bowl.map(
                    (row, index) =>
                      [[`Bowling: ${row[0].toLowerCase()}`, row[1], row[2]] as Row, b.bowl[index]!] as const,
                  ),
                );
              return (
                <table
                  key={own.competition}
                  className="numeric w-full overflow-hidden rounded-2xl bg-pitch text-center"
                >
                  <caption className="mb-1.5 text-left font-semibold">{own.competition}</caption>
                  <thead>
                    <tr className="text-sm">
                      <th scope="col" className="w-1/3 p-2.5">
                        {props.player.name}
                      </th>
                      <td />
                      <th scope="col" className="w-1/3 p-2.5">
                        {other.name}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([[name, left, better], [, right]]) => {
                      const lead = better
                        ? Math.sign(parseFloat(String(left)) - parseFloat(String(right))) * better
                        : 0;
                      return (
                        <tr key={name} className="border-t border-line/50">
                          <td className={`p-2 text-lg ${lead > 0 ? "font-extrabold text-lamp" : ""}`}>
                            {left}
                          </td>
                          <th scope="row" className="p-2 text-xs font-medium text-dust">
                            {name}
                          </th>
                          <td className={`p-2 text-lg ${lead < 0 ? "font-extrabold text-lamp" : ""}`}>
                            {right}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              );
            })}
            <button className="btn btn-quiet w-fit" onClick={props.onClose}>
              Choose somebody else
            </button>
          </div>
        );
      }}
    </Await>
  );
}

export function TeamPage({ id }: { id: string }) {
  const loaded = useLoad(`team:${id}`, () => api.team(id));
  return (
    <Await loaded={loaded} what="team" isWholePage>
      {(team) => (
        <>
          <PageTitle
            title={team.name}
            badge={team.name}
            lead={team.competitions.map(({ name }) => name).join(", ")}
          />
          <div className="grid gap-6">
            <div className="grid gap-2 sm:grid-cols-2">
              {team.competitions.map((each) => (
                <div key={each.name} className="rounded-2xl bg-pitch p-3.5">
                  <h2 className="text-lg">{each.name}</h2>
                  <p className="numeric text-sm text-dust">
                    <b className="loud text-3xl text-lamp">{Math.round((each.won / each.played) * 100)}%</b>{" "}
                    won. {each.won} won, {each.lost} lost
                    {each.other > 0 && `, ${each.other} tied or without a result`}.
                  </p>
                  <span aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-full bg-board">
                    <span
                      style={{ width: `${(each.won / each.played) * 100}%`, background: colorOf(team.name) }}
                    />
                  </span>
                </div>
              ))}
            </div>
            <Section title="Latest results">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {team.results.slice(0, 6).map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            </Section>
            <div className="grid gap-6 lg:grid-cols-2">
              <Section title="Top batters" note="Runs in the last two years">
                <RankList unit="runs" rows={leaderRows(team.batters)} />
              </Section>
              <Section title="Top bowlers" note="Wickets in the last two years">
                <RankList unit="wickets" rows={leaderRows(team.bowlers)} />
              </Section>
            </div>
            <Section title="Against other teams">
              <ul className="grid gap-1 sm:grid-cols-2">
                {team.opponents.map((other) => (
                  <li key={other.teamId}>
                    <Link
                      href={`/teams/${other.teamId}`}
                      className="flex min-h-13 items-center justify-between gap-3 rounded-xl bg-pitch px-3 hover:bg-board"
                    >
                      <span className="min-w-0 truncate font-semibold">{other.name}</span>
                      <span className="numeric shrink-0 text-sm">
                        <b>{other.won}</b> won, <b>{other.lost}</b> lost
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </>
      )}
    </Await>
  );
}
