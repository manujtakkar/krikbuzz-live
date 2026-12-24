import { useState } from "react";
import type { CompetitionPage, Leader, RankedPlayer, Rankings } from "@krikbuzz/shared";
import { api } from "../lib/api";
import {
  Await,
  Choice,
  colorOf,
  dayText,
  Empty,
  Form,
  GameCard,
  PageTitle,
  RankList,
  Section,
} from "./parts";
import { useLoad } from "./router";

const LISTS = [
  { id: "teams", name: "Teams" },
  { id: "batters", name: "Batters" },
  { id: "bowlers", name: "Bowlers" },
  { id: "allRounders", name: "All-rounders" },
  { id: "leaders", name: "Leaders and results" },
] as const;
type View = (typeof LISTS)[number]["id"];
type List = Exclude<View, "leaders">;

export function StatsPage() {
  const overview = useLoad("stats", api.stats);
  const [chosen, setChosen] = useState<string | null>(null);
  const [view, setView] = useState<View>("teams");
  return (
    <>
      <PageTitle title="Stats" lead="Rankings, leaders and records of real players" />
      <Await loaded={overview} what="statistics">
        {({ isReady, competitions }) => {
          if (!isReady)
            return (
              <Empty>The statistics are being counted for the first time. Come back in a few minutes.</Empty>
            );
          const id = chosen ?? competitions[0]!.id;
          const { matches, from, to } = competitions.find((each) => each.id === id)!;
          return (
            <div className="grid gap-3">
              <Choice label="Competition" value={id} options={competitions} onChange={setChosen} />
              <Choice
                label="What to show"
                value={view}
                options={LISTS}
                onChange={(next) => setView(next)}
                isQuiet
              />
              {view === "leaders" ? (
                <LeadersView key={id} id={id} />
              ) : (
                <RankingsView key={id} id={id} list={view} />
              )}
              <p className="text-sm text-dust">
                Counted from {matches.toLocaleString("en-GB")} matches, {dayText(from)} to {dayText(to)}. Some
                matches are missing at the source, among them most of Afghanistan's.
              </p>
            </div>
          );
        }}
      </Await>
    </>
  );
}

function RankingsView({ id, list }: { id: string; list: List }) {
  const loaded = useLoad(`rankings:${id}`, () => api.rankings(id));
  return (
    <div className="grid gap-3">
      <Await loaded={loaded} what="rankings">
        {(rankings) =>
          rankings[list].length > 0 ? (
            <Ranking rankings={rankings} list={list} />
          ) : (
            <Empty>Not enough matches in the last two years.</Empty>
          )
        }
      </Await>
      <details className="rounded-2xl bg-pitch p-3.5 text-sm text-dust">
        <summary className="font-semibold text-chalk">How these rankings work</summary>
        <div className="mt-2 grid max-w-prose gap-2">
          <p>
            These are our own Krikbuzz Form Rankings, not the rankings of the ICC. You find those at{" "}
            <a href="https://www.icc-cricket.com/rankings" className="text-lamp underline underline-offset-4">
              icc-cricket.com
            </a>
            .
          </p>
          <p>
            <b>Teams</b> start at 1500 points, and the smaller nations at 1200. A win takes points from the
            other side, and more of them when the other side was stronger. Chess uses the same method.
          </p>
          <p>
            <b>Batters</b> earn runs, plus a bonus for scoring faster than usual. <b>Bowlers</b> earn 20
            points a wicket, plus a bonus for giving away fewer runs than usual. Both count more against
            strong teams, and a performance of half a year ago counts half. Players need 8 innings in the last
            two years.
          </p>
          <p>
            <b>All-rounders</b> need to be good at both: the two ratings are multiplied.
          </p>
        </div>
      </details>
    </div>
  );
}

function Ranking({ rankings, list }: { rankings: Rankings; list: List }) {
  if (list === "teams")
    return (
      <RankList
        unit="points"
        // The ratings lie close together, so bars from zero would all look the same.
        from={1000}
        rows={rankings.teams.map((team) => ({
          ...{ key: team.teamId, href: `/teams/${team.teamId}`, name: team.name, color: colorOf(team.name) },
          ...{ note: `${team.matches} matches`, value: team.rating, aside: <Form form={team.form} /> },
        }))}
      />
    );
  return (
    <RankList
      unit="points"
      rows={rankings[list].map((player: RankedPlayer) => ({
        ...{ key: player.playerId, href: `/players/${player.playerId}`, name: player.name },
        ...{
          note: `${player.team}, ${player.matches} innings`,
          value: player.rating,
          color: colorOf(player.team),
        },
      }))}
    />
  );
}

export const leaderRows = (leaders: Leader[]) =>
  leaders.map((each) => ({
    ...{ key: each.playerId, href: `/players/${each.playerId}`, name: each.name, note: each.team },
    ...{ value: each.value, color: colorOf(each.team) },
  }));

function LeadersView({ id }: { id: string }) {
  const [season, setSeason] = useState<string | null>(null);
  const loaded = useLoad<CompetitionPage>(`competition:${id}:${season}`, () => api.competition(id, season));
  const all = useLoad<CompetitionPage>(`competition:${id}:null`, () => api.competition(id, null));
  return (
    <div className="grid gap-4">
      <Choice
        label="Season"
        value={season}
        options={[
          { id: null, name: "All time" },
          ...(all.data?.seasons.slice(0, 12) ?? []).map((each) => ({ id: each, name: each })),
        ]}
        onChange={setSeason}
        isQuiet
      />
      <Await loaded={loaded} what="leaders">
        {(page) => (
          <div className="grid gap-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Section title="Most runs">
                <RankList unit="runs" rows={leaderRows(page.runs)} />
              </Section>
              <Section title="Most wickets">
                <RankList unit="wickets" rows={leaderRows(page.wickets)} />
              </Section>
              <Section title="Most sixes">
                <RankList unit="sixes" rows={leaderRows(page.sixes)} />
              </Section>
            </div>
            <Section title="Latest results">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {page.results.map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            </Section>
          </div>
        )}
      </Await>
    </div>
  );
}
