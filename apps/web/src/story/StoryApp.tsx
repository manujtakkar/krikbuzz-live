import { Logo } from "../components/Logo";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { describeRecord, MATCHES, pathOf, type Scene } from "@krikbuzz/shared";
import { BatCursor } from "../components/BatCursor";
import { api } from "../lib/api";
import { MATCH, storyAt } from "../lib/currentMatch";
import { openFilm } from "./film";
import { Highlights } from "./Highlights";
import { WhatIf } from "./WhatIf";

const TITLES = { "what-if": "What if?", highlights: "Highlights" };

/** Pages about one whole match. They load it once, and everything after that happens on this device. */
export default function StoryApp() {
  const { page } = storyAt(location.pathname)!;
  const { scenes, error, retry } = useScenes();
  useEffect(() => {
    document.title = `${TITLES[page]} ${MATCH.title} | Krikbuzz Live`;
  }, [page]);
  return (
    <div className="isolate min-h-full bg-night">
      <header className="flex items-center justify-between gap-3 px-4 py-2 lg:px-6 lg:py-3">
        <a href="/" className="loud text-xl leading-none">
          <Logo />
        </a>
        <a href={pathOf(MATCH.id)} className="btn btn-quiet py-2!">
          Back<span className="max-sm:sr-only"> to the match</span>
        </a>
      </header>
      <main className="mx-auto max-w-7xl pb-10 lg:px-6">
        {scenes ? (
          page === "what-if" ? (
            <WhatIf scenes={scenes} />
          ) : (
            <Highlights scenes={scenes} />
          )
        ) : (
          <div className="grid min-h-80 place-content-center justify-items-center gap-3 px-4 text-center">
            <h1 className="loud text-3xl">{TITLES[page]}</h1>
            <p role="status" className="text-dust">
              {error ?? "Loading the match…"}
            </p>
            {error && (
              <button className="btn" onClick={retry}>
                Try again
              </button>
            )}
          </div>
        )}
        <OtherMatches page={page} />
      </main>
      <BatCursor />
    </div>
  );
}

function useScenes() {
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    const round = new URLSearchParams(location.search).get("round");
    api.film(round).then(
      (film) => setScenes(openFilm(film)),
      (problem: Error) => setError(problem.message),
    );
  }, []);
  useEffect(load, [load]);
  const retry = () => {
    setError(null);
    load();
  };
  return { scenes, error, retry };
}

function OtherMatches({ page }: { page: "what-if" | "highlights" }) {
  const others = useMemo(() => MATCHES.filter(({ id }) => id !== MATCH.id), []);
  return (
    <section aria-labelledby="others-title" className="mt-10 px-4 lg:px-0">
      <h2 id="others-title" className="text-xl">
        Other matches
      </h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {others.map(({ id, title, record }) => (
          <li key={id}>
            <a href={`/${page}/${id}`} className="block h-full rounded-2xl bg-pitch p-3.5 hover:bg-board">
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-dust">
                {record ? describeRecord(record) : "The last finished simulated match"}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-dust">
        Real matches from{" "}
        <a className="underline" href="https://cricsheet.org">
          Cricsheet
        </a>
        , under the{" "}
        <a className="underline" href="https://opendatacommons.org/licenses/by/1-0/">
          ODC Attribution License
        </a>
        . The score of every ball is real. The record does not say where the ball went, so its path is our
        drawing.
      </p>
    </section>
  );
}

/** A small label over the stadium. */
export function Tag({ children, isLoud = false }: { children: ReactNode; isLoud?: boolean }) {
  return (
    <p
      className={`numeric w-fit rounded-full px-3 py-1.5 text-sm font-semibold ${isLoud ? "bg-lamp text-night" : "bg-night/80 text-chalk"}`}
    >
      {children}
    </p>
  );
}
