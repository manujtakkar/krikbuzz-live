import { Logo } from "../components/Logo";
import { useEffect, useRef } from "react";
import { BatCursor } from "../components/BatCursor";
import { MatchesPage } from "./MatchesPage";
import { GamePage, MatchPage, SeriesPage } from "./MatchPage";
import { PlayerPage, TeamPage } from "./PlayerPage";
import { Link, routeAt, usePath, type Route } from "./router";
import { SearchPage } from "./SearchPage";
import { StatsPage } from "./StatsPage";

const NAV = [
  {
    href: "/",
    name: "Live",
    pages: [],
    icon: "M10 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M5.2 5.2a6.8 6.8 0 0 0 0 9.6M14.8 5.2a6.8 6.8 0 0 1 0 9.6",
  },
  {
    href: "/matches",
    name: "Matches",
    pages: ["matches", "series"],
    icon: "M3.500 5h13v11h-13zM3.500 8.500h13M7 3v3.500M13 3v3.500",
  },
  {
    href: "/stats",
    name: "Stats",
    pages: ["stats", "players", "teams", "games"],
    icon: "M4.500 16.500v-5M10 16.500v-13M15.500 16.500v-8",
  },
  {
    href: "/search",
    name: "Search",
    pages: ["search"],
    icon: "M9 3.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11M13 13l4 4",
  },
];

/** Everything about real cricket: matches, series, teams, players and rankings. */
export default function CricketApp() {
  const path = usePath();
  const route = routeAt(path) ?? { page: "matches", id: null };
  const main = useRef<HTMLElement>(null);
  const isFirst = useRef(true);
  useTitle(main, path);
  useEffect(() => {
    // After a link, people with a screen reader continue at the top of the new page.
    if (!isFirst.current) main.current?.focus({ preventScroll: true });
    isFirst.current = false;
  }, [path]);
  return (
    <div className="isolate min-h-full bg-night">
      <header className="sticky top-0 z-10 bg-pitch">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-3 py-2">
          <a href="/" className="loud text-xl leading-none">
            <Logo />
          </a>
          <Nav page={route.page} className="hidden gap-1 sm:flex" />
        </div>
      </header>
      <main
        ref={main}
        tabIndex={-1}
        className="mx-auto max-w-6xl px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none sm:pb-12"
      >
        <Page route={route} />
        <footer className="mt-8 border-t border-line/50 pt-3 text-xs text-dust">
          Live scores and fixtures from{" "}
          <a className="underline" href="https://cricketdata.org">
            CricketData
          </a>
          . Statistics counted by us from{" "}
          <a className="underline" href="https://cricsheet.org">
            Cricsheet
          </a>
          , under the{" "}
          <a className="underline" href="https://opendatacommons.org/licenses/by/1-0/">
            Open Data Commons Attribution License
          </a>
          .
        </footer>
      </main>
      <Nav
        page={route.page}
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 bg-pitch pb-[env(safe-area-inset-bottom)] sm:hidden"
      />
      <BatCursor />
    </div>
  );
}

function Page({ route: { page, id } }: { route: Route }) {
  if (page === "matches") return id ? <MatchPage key={id} id={id} /> : <MatchesPage />;
  if (page === "stats") return <StatsPage />;
  if (page === "search") return <SearchPage />;
  if (page === "series") return <SeriesPage key={id} id={id!} />;
  if (page === "players") return <PlayerPage key={id} id={id!} />;
  if (page === "teams") return <TeamPage key={id} id={id!} />;
  return <GamePage key={id} id={id!} />;
}

function Nav({ page, className }: { page: string; className: string }) {
  return (
    <nav aria-label="Main" className={className}>
      {NAV.map(({ href, name, pages, icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pages.includes(page) ? "page" : undefined}
          className="grid min-h-13 place-content-center justify-items-center gap-0.5 text-[0.7rem] font-semibold text-dust hover:text-chalk focus-visible:-outline-offset-3 aria-[current=page]:bg-board aria-[current=page]:text-chalk max-sm:aria-[current=page]:shadow-[inset_0_3px_0_var(--color-ball)] sm:flex sm:min-h-10 sm:items-center sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-sm"
        >
          <svg
            viewBox="0 0 20 20"
            className="size-5 sm:size-4"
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
        </Link>
      ))}
    </nav>
  );
}

/** The heading of the page becomes the title of the browser's tab, also when it is loaded later. */
function useTitle(main: React.RefObject<HTMLElement | null>, path: string): void {
  useEffect(() => {
    const update = () => {
      const heading = main.current?.querySelector("h1")?.textContent;
      document.title = heading ? `${heading} | Krikbuzz Live` : "Krikbuzz Live";
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(main.current!, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [main, path]);
}
