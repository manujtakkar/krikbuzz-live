import { useEffect, useRef, useState } from "react";
import type { WorldMatch, WorldScores as Scores } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { timeOf } from "../lib/match";

const REFRESH_MS = 5 * 60_000;

/** Real matches that are played now, by league. The button is there only when the server has a data provider. */
export function WorldScores({ className }: { className: string }) {
  const [scores, setScores] = useState<Scores | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // An old score is still right about the past, so an error changes nothing.
    const load = () => !document.hidden && void api.world().then(setScores, () => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  if (!scores || scores.matches.length === 0) return null;

  const live = scores.matches.filter((match) => match.stage === "live").length;
  const leagues = Map.groupBy(scores.matches, (match) => match.league);
  return (
    <>
      <button className={className} onClick={() => dialog.current?.showModal()}>
        <span className="flex items-center gap-1.5 text-xs leading-4">
          <span aria-hidden="true" className="size-2 rounded-full bg-ball" />
          Around the world
        </span>
        <span className="text-left text-sm leading-5 font-semibold text-chalk">
          {live > 0 ? `${live} live now` : `${scores.matches.length} real matches`}
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="world-title"
        className="dialog max-h-[85dvh] overflow-y-auto"
        // A click on the dark area around the dialog closes it.
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="world-title" className="text-2xl">
              Around the world
            </h2>
            <p className="text-sm text-dust">
              Real matches from CricketData{scores.updatedAt && `, as of ${timeOf(scores.updatedAt)}`}
            </p>
          </div>
          <button className="btn btn-quiet" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        <div className="grid gap-4">
          {[...leagues].map(([league, matches]) => (
            <section key={league}>
              <h3 className="mb-1.5 text-base text-lamp">{league}</h3>
              <ul className="grid gap-2">
                {matches.map((match) => (
                  <WorldRow key={match.id} match={match} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}

function WorldRow({ match }: { match: WorldMatch }) {
  return (
    <li className="rounded-2xl bg-night px-3 py-2.5">
      {match.teams.map((team) => (
        <p key={team.name} className="numeric flex justify-between gap-3">
          <span className="truncate font-semibold">{team.name}</span>
          <span className="shrink-0">{team.score ?? "–"}</span>
        </p>
      ))}
      <p className={`mt-1 text-sm ${match.stage === "live" ? "font-medium text-cherry-light" : "text-dust"}`}>
        {match.status}
      </p>
    </li>
  );
}
