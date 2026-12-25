import { MATCHES, pathOf, scoreOf, type MatchInfo, type MatchScore } from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import type { Feed } from "../lib/feed";

/** Every match with its score. It opens on a tap, so the page itself shows one match only. */
export function MatchPicker({ feed, isOffline }: { feed: Feed; isOffline: boolean }) {
  // The list comes every few seconds, but the match on this page moves with every ball.
  const scores = new Map(feed.scores.map((score) => [score.id, score]));
  if (feed.snapshot) scores.set(MATCH.id, scoreOf(MATCH.id, feed.snapshot.state));
  return (
    <>
      <button
        popoverTarget="matches"
        className="flex h-10 items-center gap-1.5 rounded-full bg-board px-4 text-sm font-semibold hover:bg-line max-[359px]:px-3"
      >
        Matches
        <span aria-hidden="true" className="text-dust">
          ▾
        </span>
      </button>
      <nav
        id="matches"
        popover="auto"
        aria-label="Matches"
        className="fixed inset-auto top-15 right-3 m-0 w-[min(21rem,calc(100vw-1.5rem))] rounded-3xl bg-board-dark p-3 text-chalk shadow-2xl ring-1 ring-line lg:top-20 lg:right-8"
      >
        <ul className="grid gap-1.5">
          {MATCHES.map((match) => (
            <li key={match.id}>
              <a
                href={pathOf(match.id)}
                aria-current={match === MATCH ? "page" : undefined}
                className="grid min-h-15 content-center gap-0.5 rounded-2xl px-4 text-dust hover:bg-board aria-[current=page]:bg-chalk aria-[current=page]:text-night"
              >
                <Occasion match={match} result={scores.get(match.id)?.result} isOffline={isOffline} />
                <Score match={match} score={scores.get(match.id)} />
              </a>
            </li>
          ))}
          <li>
            <a
              href="/matches"
              className="mt-1 grid min-h-12 place-content-center rounded-full bg-board font-semibold hover:bg-line"
            >
              Real matches today
            </a>
          </li>
        </ul>
      </nav>
    </>
  );
}

/**
 * What is played here, and whether it happens now or is an old match that is played again. When it is
 * over, the result takes this place.
 */
function Occasion(props: { match: MatchInfo; result?: string | null; isOffline: boolean }) {
  const {
    match: { record },
    result,
    isOffline,
  } = props;
  return (
    <span className="flex items-center gap-1.5 text-xs leading-4 whitespace-nowrap">
      {record ? (
        <>
          <svg
            viewBox="0 0 12 12"
            className="size-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 6a4 4 0 1 0 1.3-3M3.2.8V3.2H5.6" strokeLinejoin="round" />
          </svg>
          <span>
            <span className="sr-only">Replay, </span>
            {result ?? `${record.event} ${record.date.slice(0, 4)}`}
          </span>
        </>
      ) : (
        <>
          <span
            aria-hidden="true"
            className={`mx-0.5 size-2 rounded-full ${isOffline ? "bg-dust" : "bg-ball"}`}
          />
          {result ?? (isOffline ? "Demo match" : "Demo match, live")}
        </>
      )}
    </span>
  );
}

/** Both teams in the order in which they bat. The one that is batting stands out. */
function Score({ match, score }: { match: MatchInfo; score: MatchScore | undefined }) {
  const innings = score?.score ?? [];
  const waiting = match.teams.filter((team) => !innings.some((each) => each.teamId === team.id));
  const codeOf = (teamId: string) => match.teams.find((team) => team.id === teamId)!.code;
  return (
    <span className="numeric flex gap-2.5 leading-6 whitespace-nowrap">
      {innings.map(({ teamId, runs, wickets, overs }, index) => {
        const isBatting = index === innings.length - 1;
        return (
          <span key={teamId} className={isBatting ? "font-bold in-[a:not([aria-current])]:text-chalk" : ""}>
            {codeOf(teamId)} {runs}/{wickets}
            {isBatting && <span className="font-normal"> ({overs})</span>}
          </span>
        );
      })}
      {waiting.map((team) => (
        <span key={team.id}>{team.code}</span>
      ))}
    </span>
  );
}
