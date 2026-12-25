import { useMemo } from "react";
import type { WorldMatch } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { Store, useStore } from "../lib/store";
import { Await, Choice, Empty, MatchCard, PageTitle, timeText } from "./parts";
import { Link, useLoad } from "./router";

const STAGES = [
  { id: "live", name: "Live" },
  { id: "finished", name: "Results" },
  { id: "upcoming", name: "Upcoming" },
] as const;
const KINDS = [
  { id: "all", name: "All" },
  { id: "international", name: "International" },
  { id: "leagues", name: "Leagues" },
  { id: "women", name: "Women" },
] as const;
type Stage = (typeof STAGES)[number]["id"];
type Kind = (typeof KINDS)[number]["id"];

/** Kept outside the page, so the way back from a match leads to the same list. */
const stageStore = new Store<Stage | null>(null);
const kindStore = new Store<Kind>("all");

const fits: Record<Kind, (match: WorldMatch) => boolean> = {
  all: () => true,
  international: (match) => match.isInternational,
  leagues: (match) => !match.isInternational,
  women: (match) => match.isWomen,
};

export function MatchesPage() {
  const world = useLoad("world", api.world, 60_000);
  const chosen = useStore(stageStore);
  const kind = useStore(kindStore);
  return (
    <>
      <PageTitle title="Matches" lead="Real cricket from around the world" />
      <Await loaded={world} what="list of matches">
        {({ isConnected, updatedAt, matches }) => {
          // With nothing live, an empty first screen would be a poor welcome.
          const stage =
            chosen ?? STAGES.find(({ id }) => matches.some((match) => match.stage === id))?.id ?? "live";
          const own = matches.filter((match) => match.stage === stage && fits[kind](match));
          return (
            <div className="grid gap-3">
              <Choice
                label="Which matches"
                value={stage}
                options={STAGES.map(({ id, name }) => ({
                  id,
                  name: `${name} ${matches.filter((match) => match.stage === id && fits[kind](match)).length}`,
                }))}
                onChange={(next) => stageStore.set(next)}
              />
              <Choice
                label="Kind of cricket"
                value={kind}
                options={KINDS}
                onChange={(next) => kindStore.set(next)}
                isQuiet
              />
              {own.length > 0 ? (
                <ByLeague matches={own} />
              ) : (
                <Empty>
                  {!isConnected
                    ? "Scores of real matches are switched off on this server."
                    : matches.length === 0
                      ? "The scores of today could not be loaded yet. Try again in a few minutes."
                      : stage === "live"
                        ? "Nothing of this kind is being played right now. Our own match is always live."
                        : "Nothing here at the moment."}{" "}
                  <a href="/" className="font-semibold text-lamp underline underline-offset-4">
                    Watch our simulated match
                  </a>
                </Empty>
              )}
              {updatedAt && (
                <p className="text-sm text-dust">
                  From CricketData, updated at {timeText(updatedAt)}. Scores can be some minutes behind play.
                </p>
              )}
            </div>
          );
        }}
      </Await>
    </>
  );
}

function ByLeague({ matches }: { matches: WorldMatch[] }) {
  const leagues = useMemo(() => [...Map.groupBy(matches, (match) => match.league)], [matches]);
  return (
    <div className="grid gap-5">
      {leagues.map(([league, own]) => {
        const seriesId = own.find((match) => match.seriesId)?.seriesId;
        return (
          <section key={league} aria-label={league}>
            <h2 className="mb-2 flex items-center justify-between gap-3 text-lg">
              <span className="min-w-0">{league}</span>
              {seriesId && (
                <Link
                  href={`/series/${encodeURIComponent(seriesId)}`}
                  className="grid min-h-9 shrink-0 place-content-center rounded-full bg-board px-3 text-sm font-semibold not-italic hover:bg-line"
                >
                  <span>
                    Table<span className="sr-only"> and all matches of {league}</span>
                  </span>
                </Link>
              )}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {own.map((match) => (
                <MatchCard key={match.id} match={match} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
