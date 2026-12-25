import { useDeferredValue, useId, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { Await, Badge, Empty, PageTitle } from "./parts";
import { Link, useLoad } from "./router";

const ROW =
  "flex min-h-13 items-center gap-3 rounded-xl bg-pitch px-3 hover:bg-board focus-visible:-outline-offset-3";

const EXAMPLES = ["Kohli", "Bumrah", "Rohit", "Mandhana", "India", "Australia"];

/** Finds players and teams. With `onPick` it chooses a player instead of opening the page. */
export function SearchBox(props: {
  label?: string;
  onPick?(player: { id: string; name: string }): void;
  isFirst?: boolean;
}) {
  const { label = "Find a player or a team", onPick, isFirst } = props;
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        className="field"
        placeholder={label}
        value={text}
        autoComplete="off"
        autoFocus={isFirst}
        maxLength={60}
        onChange={(event) => setText(event.target.value)}
      />
      {query.length >= 2 ? (
        <Results query={query} onPick={onPick} />
      ) : (
        isFirst && (
          <div className="mt-3 grid gap-3">
            <h2 className="loud text-lg">Try one of these</h2>
            <ul className="flex flex-wrap gap-2">
              {EXAMPLES.map((name) => (
                <li key={name}>
                  <button
                    className="min-h-11 rounded-xl border border-line bg-pitch px-4 font-semibold hover:bg-board"
                    onClick={() => setText(name)}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}
    </div>
  );
}

function Results({ query, onPick }: { query: string; onPick?(player: { id: string; name: string }): void }) {
  const loaded = useLoad(`search:${query.toLowerCase()}`, () => api.searchStats(query));
  return (
    <Await loaded={loaded} what="search">
      {({ players, teams }) => {
        const shown = onPick ? [] : teams;
        if (players.length + shown.length === 0)
          return <Empty>Nothing found for “{query}”. Try the surname only.</Empty>;
        return (
          <ul className="grid gap-1" aria-label="Search results">
            {shown.map((team) => (
              <li key={team.id}>
                <Link href={`/teams/${team.id}`} className={ROW}>
                  <Badge name={team.name} />
                  <span className="font-semibold">{team.name}</span>
                </Link>
              </li>
            ))}
            {players.map((player) => {
              const content: ReactNode = (
                <>
                  <Badge name={player.team} />
                  <span className="min-w-0 text-left">
                    <span className="block truncate font-semibold">{player.name}</span>
                    <span className="block truncate text-xs text-dust">{player.team}</span>
                  </span>
                </>
              );
              return (
                <li key={player.id}>
                  {onPick ? (
                    <button className={`${ROW} w-full`} onClick={() => onPick(player)}>
                      {content}
                    </button>
                  ) : (
                    <Link href={`/players/${player.id}`} className={ROW}>
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        );
      }}
    </Await>
  );
}

export function SearchPage() {
  return (
    <>
      <PageTitle title="Search" lead="Players and teams from thousands of real matches" />
      <SearchBox isFirst />
    </>
  );
}
