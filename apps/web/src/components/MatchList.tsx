import { useEffect, useRef } from "react";
import { MATCHES, pathOf, scoreOf, type MatchInfo, type MatchScore } from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import type { Feed } from "../lib/feed";

const CHIP =
  "grid h-11 min-w-44 content-center rounded-xl bg-night px-3 lg:bg-pitch text-dust hover:bg-board focus-visible:-outline-offset-3 sideways:h-10";

/** The way to real cricket. It comes first, because on a phone the end of this row is out of sight. */
const DOORS = [
  { href: "/matches", name: "Matches", icon: "M3.500 5h13v11h-13zM3.500 8.500h13M7 3v3.500M13 3v3.500" },
  { href: "/stats", name: "Stats", icon: "M4.500 16.500v-5M10 16.500v-13M15.500 16.500v-8" },
];
const DOOR =
  "grid h-11 w-15 place-content-center justify-items-center gap-0.5 rounded-xl text-xs font-semibold text-dust hover:bg-board hover:text-chalk focus-visible:-outline-offset-3 sideways:h-10";

/** Every match with its score, always in sight. A link opens the page of that match. */
export function MatchList(props: { feed: Feed; isOffline: boolean; className?: string }) {
  const { feed, isOffline, className = "" } = props;
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => current.current?.scrollIntoView({ block: "nearest", inline: "nearest" }), []);
  // The list comes every few seconds, but the match on this page moves with every ball.
  const scores = new Map(feed.scores.map((score) => [score.id, score]));
  if (feed.snapshot) scores.set(MATCH.id, scoreOf(MATCH.id, feed.snapshot.state));
  return (
    <nav aria-label="Matches" className={className}>
      {/* `relative` keeps the text for screen readers inside. Without it the whole page could scroll sideways. */}
      <ul className="relative flex gap-1 overflow-x-auto overscroll-x-contain px-3 [scrollbar-width:none] sideways:px-0 lg:px-0">
        {DOORS.map(({ href, name, icon }) => (
          <li key={href} className="shrink-0">
            <a href={href} className={DOOR}>
              <svg
                viewBox="0 0 20 20"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={icon} />
              </svg>
              {name}
            </a>
          </li>
        ))}
        {MATCHES.map((match) => {
          const isCurrent = match === MATCH;
          return (
            <li key={match.id} className="shrink-0">
              <a
                ref={isCurrent ? current : null}
                href={pathOf(match.id)}
                aria-current={isCurrent ? "page" : undefined}
                className={`${CHIP} aria-[current=page]:bg-chalk aria-[current=page]:text-night`}
              >
                <Occasion match={match} result={scores.get(match.id)?.result} isOffline={isOffline} />
                <Score match={match} score={scores.get(match.id)} />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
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
    <span className="numeric flex gap-2.5 text-sm leading-5 whitespace-nowrap">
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
