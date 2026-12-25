import type { WorldMatch } from "@krikbuzz/shared";
import { api } from "../lib/api";
import {
  Await,
  Badge,
  dayText,
  Empty,
  GameCard,
  MatchCard,
  PageTitle,
  Scorecards,
  Section,
  timeText,
} from "./parts";
import { Link, useLoad } from "./router";
import { Watch } from "./Watch";

const MISSING = {
  "not-started": "The scorecard opens when the match starts.",
  "not-offered": "Our provider has no scorecard for this match.",
  "try-later": "The scorecard could not be loaded just now. It will be tried again soon.",
};

/** One real match of these days: the score, the state of play and the scorecard. */
export function MatchPage({ id }: { id: string }) {
  const page = useLoad(`match:${id}`, () => api.worldMatch(id), 60_000);
  return (
    <Await loaded={page} what="match" isWholePage>
      {({ match, video, toss, innings, missing, updatedAt }) => (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Hero match={match} />
          <p className="text-sm text-dust">
            {[match.venue, toss].filter(Boolean).map((each) => `${each}. `)}
            {updatedAt && `Updated at ${timeText(updatedAt)}, from CricketData.`}
          </p>
          {match.stage !== "finished" || video ? <Watch matchId={match.id} video={video} /> : null}
          {missing ? <Empty>{MISSING[missing]}</Empty> : <Scorecards innings={innings} />}
          {match.seriesId && (
            <Link
              href={`/series/${encodeURIComponent(match.seriesId)}`}
              className="btn btn-quiet grid w-fit place-content-center"
            >
              Table and all matches
            </Link>
          )}
        </div>
      )}
    </Await>
  );
}

function Hero({ match }: { match: WorldMatch }) {
  const isLive = match.stage === "live";
  return (
    <div className="rounded-3xl bg-board p-4 sm:p-6">
      <h1 tabIndex={-1} className="mb-4 text-sm font-semibold text-dust outline-none">
        {isLive && <span className="mr-2 rounded-full bg-ball px-2 py-0.5 text-night">Live</span>}
        {match.title}
        <span className="block sm:inline sm:before:content-['_·_']">{match.league}</span>
      </h1>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-8">
        {match.teams.map((team) => (
          <p key={team.name} className="flex items-center gap-3">
            <Badge name={team.name} code={team.code} isLarge />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{team.name}</span>
              <span className="loud numeric block text-3xl leading-tight">{team.score ?? "–"}</span>
            </span>
          </p>
        ))}
      </div>
      <p className={`mt-4 text-lg font-semibold ${isLive ? "text-lamp" : ""}`}>
        {match.stage === "upcoming" && match.startsAt
          ? `Starts on ${dayText(match.startsAt)} at ${timeText(match.startsAt)}, your time`
          : match.status}
      </p>
    </div>
  );
}

export function SeriesPage({ id }: { id: string }) {
  const page = useLoad(`series:${id}`, () => api.worldSeries(id), 5 * 60_000);
  return (
    <Await loaded={page} what="series" isWholePage>
      {({ name, matches, table, updatedAt }) => {
        const of = (stage: WorldMatch["stage"]) => matches.filter((match) => match.stage === stage);
        const groups = [
          ["Live", of("live")],
          ["Upcoming", of("upcoming").slice(0, 12)],
          ["Results", of("finished").reverse()],
        ] as const;
        return (
          <>
            <PageTitle
              title={name}
              lead={`${matches.length} matches. From CricketData, updated at ${timeText(updatedAt)}`}
            />
            <div className="grid gap-6">
              {table.length > 0 && (
                <Section title="Points table">
                  <div
                    className="overflow-x-auto rounded-2xl bg-pitch p-3.5"
                    tabIndex={0}
                    role="group"
                    aria-label="Points table, scrolls sideways"
                  >
                    <table className="numeric w-full text-sm">
                      <thead className="text-dust">
                        <tr>
                          <th scope="col" className="pb-1 text-left font-medium">
                            Team
                          </th>
                          {["Played", "Won", "Lost", "Tied", "No result"].map((each) => (
                            <th key={each} scope="col" className="px-1.5 pb-1 text-right font-medium">
                              {each}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.map((row) => (
                          <tr key={row.team} className="border-t border-line/50">
                            <th scope="row" className="py-2 text-left font-semibold">
                              {row.team}
                            </th>
                            <td className="px-1.5 text-right">{row.played}</td>
                            <td className="px-1.5 text-right text-base font-bold text-lamp">{row.won}</td>
                            <td className="px-1.5 text-right">{row.lost}</td>
                            <td className="px-1.5 text-right">{row.tied}</td>
                            <td className="px-1.5 text-right">{row.noResult}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              )}
              {groups.map(
                ([title, own]) =>
                  own.length > 0 && (
                    <Section key={title} title={title}>
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {own.map((match) => (
                          <MatchCard key={match.id} match={match} />
                        ))}
                      </div>
                    </Section>
                  ),
              )}
            </div>
          </>
        );
      }}
    </Await>
  );
}

/** A match from the archive. */
export function GamePage({ id }: { id: string }) {
  const page = useLoad(`game:${id}`, () => api.game(id));
  return (
    <Await loaded={page} what="match" isWholePage>
      {({ game, innings }) => (
        <div className="grid gap-4">
          <PageTitle title={game.teams.map(({ name }) => name).join(" v ")} lead={game.venue} />
          <GameCard game={game} />
          {innings.length > 0 ? <Scorecards innings={innings} /> : <Empty>No ball was bowled.</Empty>}
          <p className="flex flex-wrap gap-2">
            {game.teams.map((team) => (
              <Link
                key={team.teamId}
                href={`/teams/${team.teamId}`}
                className="btn btn-quiet grid place-content-center"
              >
                {team.name}
              </Link>
            ))}
          </p>
        </div>
      )}
    </Await>
  );
}
