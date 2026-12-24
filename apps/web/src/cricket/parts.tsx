import type { ReactNode } from "react";
import type { GameSummary, InningsCard, WorldMatch } from "@krikbuzz/shared";
import { ApiError } from "../lib/api";
import { Link, type Loaded } from "./router";

/** "24 Dec", with the year when it is another one. */
export function dayText(date: string | number): string {
  const day = new Date(date);
  const year = day.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}
export const timeText = (at: number) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Colours that fans know from the shirts, light enough for dark letters. */
const SHIRTS: Record<string, string> = {
  India: "#5aa9ff",
  Australia: "#ffd23f",
  England: "#b4c8f5",
  Pakistan: "#4fcf8b",
  "South Africa": "#63d3a0",
  "New Zealand": "#cfd6e6",
  "West Indies": "#f08a9b",
  "Sri Lanka": "#ffbe5c",
  Bangladesh: "#5fd27a",
  Afghanistan: "#6fa8f5",
  Ireland: "#7fe08a",
  Zimbabwe: "#ff9b85",
  Scotland: "#b3a4ff",
  Netherlands: "#ffa24d",
  Nepal: "#ff8fa6",
  "Chennai Super Kings": "#ffd84a",
  "Mumbai Indians": "#6cb2ff",
  "Royal Challengers Bengaluru": "#ff8a80",
  "Kolkata Knight Riders": "#bda2ff",
  "Delhi Capitals": "#7fa8ff",
  "Punjab Kings": "#ff9c9c",
  "Rajasthan Royals": "#ff9fd0",
  "Sunrisers Hyderabad": "#ffa45c",
  "Gujarat Titans": "#8fb3d9",
  "Lucknow Super Giants": "#7fdcef",
};
/** For everybody else. These sit well next to each other on the dark page. */
const PALETTE = ["#8fb8ff", "#ffb27a", "#7fdcc4", "#ffd57a", "#c3aeff", "#ff9fb2", "#8fd9f2", "#b9dd84"];

/** The same colour for a team on every page. We draw our own badges, because the real ones are protected. */
export function colorOf(team: string): string {
  const name = team.replace(/ Women$/, "");
  let hash = 7;
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return SHIRTS[name] ?? PALETTE[hash % PALETTE.length]!;
}
const initials = (name: string) => {
  const words = name.replace(/ Women$/, "").split(/[\s-]+/);
  return (words.length > 1 ? words.map((word) => word[0]).join("") : name).slice(0, 3).toUpperCase();
};

export function Badge(props: { name: string; code?: string; isLarge?: boolean }) {
  const { name, code, isLarge } = props;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 -skew-x-6 place-items-center font-extrabold text-night [font-stretch:80%] ${isLarge ? "size-16 rounded-2xl text-2xl" : "h-7 w-10 rounded-lg text-xs"}`}
      style={{ background: colorOf(name) }}
    >
      {(code ?? initials(name)).slice(0, 4)}
    </span>
  );
}

export function PageTitle(props: { title: string; lead?: ReactNode; badge?: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      {props.badge && <Badge name={props.badge} isLarge />}
      <div className="min-w-0">
        <h1 tabIndex={-1} className="loud text-3xl leading-none text-balance outline-none sm:text-4xl">
          {props.title}
        </h1>
        {props.lead && <div className="mt-1.5 text-sm text-dust">{props.lead}</div>}
      </div>
    </div>
  );
}

export function Section(props: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={props.title} className="min-w-0">
      <h2 className="text-xl">{props.title}</h2>
      {props.note && <p className="text-sm text-dust">{props.note}</p>}
      <div className="mt-2">{props.children}</div>
    </section>
  );
}

/** One choice out of a few. It scrolls sideways when a phone is too narrow. */
export function Choice<T extends string | null>(props: {
  label: string;
  value: T;
  options: readonly { id: T; name: string }[];
  onChange(value: T): void;
  isQuiet?: boolean;
}) {
  const { label, value, options, onChange, isQuiet } = props;
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]"
    >
      {options.map(({ id, name }) => (
        <button
          key={id}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
          className={`min-h-11 shrink-0 rounded-full bg-pitch px-4 text-sm font-bold text-dust hover:text-chalk focus-visible:-outline-offset-3 ${isQuiet ? "aria-pressed:bg-board aria-pressed:text-chalk aria-pressed:ring-1 aria-pressed:ring-dust aria-pressed:ring-inset" : "aria-pressed:bg-chalk aria-pressed:text-night"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Shows the page as soon as there is something to show, and says plainly why when there is not. */
export function Await<T>(props: {
  loaded: Loaded<T>;
  what: string;
  /** The page has no title of its own until it is loaded, so a problem becomes its title. */
  isWholePage?: boolean;
  children(data: T): ReactNode;
}): ReactNode {
  const { data, error, retry } = props.loaded;
  if (data) {
    return (
      <>
        {error !== null && (
          <p role="status" className="mb-3 rounded-xl bg-board-dark px-3 py-2 text-sm">
            Could not get news just now. This is the last answer.
          </p>
        )}
        {props.children(data)}
      </>
    );
  }
  if (error !== null) {
    const isMissing = error instanceof ApiError && error.status === 404;
    const Title = props.isWholePage ? "h1" : "p";
    return (
      <div role="alert" className="grid justify-items-start gap-3 rounded-2xl bg-pitch p-5">
        <Title className="text-lg font-semibold">
          {isMissing ? `This ${props.what} is not here.` : `The ${props.what} could not be loaded.`}
        </Title>
        <p className="text-dust">
          {isMissing
            ? "The address may be old or mistyped."
            : error instanceof ApiError
              ? error.message
              : "Something went wrong."}
        </p>
        {isMissing ? (
          <Link href="/matches" className="btn grid place-content-center">
            All matches
          </Link>
        ) : (
          <button className="btn" onClick={retry}>
            Try again
          </button>
        )}
      </div>
    );
  }
  return (
    <div role="status" className="grid gap-2">
      <span className="sr-only">Loading the {props.what}…</span>
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className="h-24 rounded-2xl bg-pitch motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

const CARD =
  "block rounded-2xl bg-pitch p-3.5 transition-colors hover:bg-board focus-visible:-outline-offset-3";

function TeamLine(props: { name: string; code?: string; score: string | null; isStrong: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Badge name={props.name} code={props.code} />
      <span className={`min-w-0 flex-1 truncate ${props.isStrong ? "font-bold" : "text-dust"}`}>
        {props.name}
      </span>
      {props.score && (
        <span className={`numeric shrink-0 text-right ${props.isStrong ? "font-bold" : "text-dust"}`}>
          {props.score}
        </span>
      )}
    </span>
  );
}

/** A real match in a list. */
export function MatchCard({ match, withLeague = false }: { match: WorldMatch; withLeague?: boolean }) {
  const { stage, startsAt, status } = match;
  const isLive = stage === "live";
  return (
    <Link href={`/matches/${encodeURIComponent(match.id)}`} className={CARD}>
      <span className="mb-2 flex items-center gap-2 text-xs font-semibold text-dust">
        {isLive && (
          <span className="flex items-center gap-1.5 rounded-full bg-ball px-2 py-0.5 text-night">Live</span>
        )}
        {match.format && <span>{match.format}</span>}
        <span className="min-w-0 truncate">{withLeague ? match.league : match.title.split(", ").at(1)}</span>
        {!isLive && startsAt && <span className="ml-auto shrink-0">{dayText(startsAt)}</span>}
      </span>
      <span className="grid gap-1.5">
        {match.teams.map((team) => (
          <TeamLine
            key={team.name}
            {...team}
            isStrong={
              isLive ||
              stage === "upcoming" ||
              status.toLowerCase().startsWith(`${team.name.toLowerCase()} won`)
            }
          />
        ))}
      </span>
      <span className={`mt-2 block text-sm ${isLive ? "font-semibold text-lamp" : "text-dust"}`}>
        {stage === "upcoming" && startsAt ? `Starts at ${timeText(startsAt)}, your time` : status}
      </span>
    </Link>
  );
}

/** A match from the archive in a list. */
export function GameCard({ game }: { game: GameSummary }) {
  return (
    <Link href={`/games/${encodeURIComponent(game.id)}`} className={CARD}>
      <span className="mb-2 flex justify-between gap-3 text-xs font-semibold text-dust">
        <span className="min-w-0 truncate">{game.event}</span>
        <span className="shrink-0">{dayText(game.date)}</span>
      </span>
      <span className="grid gap-1.5">
        {game.teams.map((team) => (
          <TeamLine key={team.teamId} name={team.name} score={team.score} isStrong={team.isWinner} />
        ))}
      </span>
      <span className="mt-2 block text-sm text-dust">{game.result}</span>
    </Link>
  );
}

export function PlayerName({ id, name }: { id: string | null; name: string }) {
  if (!id) return name;
  return (
    <Link
      href={`/players/${id}`}
      className="underline decoration-line underline-offset-4 hover:decoration-lamp"
    >
      {name}
    </Link>
  );
}

const rate = (runs: number, balls: number) => (balls > 0 ? ((runs / balls) * 100).toFixed(0) : "–");
const cell = "px-1.5 text-right";

/** The full scorecard, one innings below the other. */
export function Scorecards({ innings }: { innings: InningsCard[] }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {innings.map((card, index) => (
        <section
          key={index}
          aria-label={`${card.title} innings`}
          className="min-w-0 rounded-2xl bg-pitch p-3.5"
        >
          <h2 className="mb-2 flex items-baseline justify-between gap-3 text-xl">
            <span className="min-w-0 truncate">{card.title}</span>
            <span className="numeric shrink-0">{card.score}</span>
          </h2>
          <table className="numeric w-full text-sm">
            <thead className="text-dust">
              <tr>
                <th scope="col" className="pb-1 text-left font-medium">
                  Batter
                </th>
                {["Runs", "Balls", "4s", "6s"].map((name) => (
                  <th key={name} scope="col" className={`${cell} pb-1 font-medium`}>
                    {name}
                  </th>
                ))}
                <th scope="col" className={`${cell} hidden pb-1 font-medium sm:table-cell`}>
                  Rate
                </th>
              </tr>
            </thead>
            <tbody>
              {card.batting.map((row, place) => (
                <tr key={place} className="border-t border-line/50">
                  <th scope="row" className="py-2 text-left font-semibold">
                    <PlayerName id={row.playerId} name={row.name} />
                    <span className="block text-xs font-normal text-dust">{row.how}</span>
                  </th>
                  <td className={`${cell} text-base font-bold`}>{row.runs}</td>
                  <td className={cell}>{row.balls}</td>
                  <td className={cell}>{row.fours}</td>
                  <td className={cell}>{row.sixes}</td>
                  <td className={`${cell} hidden sm:table-cell`}>{rate(row.runs, row.balls)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {card.extras !== null && (
            <p className="border-t border-line/50 pt-2 text-sm text-dust">Extras {card.extras}</p>
          )}
          {card.bowling.length > 0 && (
            <table className="numeric mt-3 w-full text-sm">
              <thead className="text-dust">
                <tr>
                  <th scope="col" className="pb-1 text-left font-medium">
                    Bowler
                  </th>
                  {["Overs", "Maidens", "Runs", "Wickets"].map((name) => (
                    <th key={name} scope="col" className={`${cell} pb-1 font-medium`}>
                      {name === "Maidens" ? (
                        <abbr title="Maidens" className="no-underline">
                          Mdn
                        </abbr>
                      ) : name === "Wickets" ? (
                        <abbr title="Wickets" className="no-underline">
                          Wkt
                        </abbr>
                      ) : (
                        name
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {card.bowling.map((row, place) => (
                  <tr key={place} className="border-t border-line/50">
                    <th scope="row" className="py-2 text-left font-semibold">
                      <PlayerName id={row.playerId} name={row.name} />
                    </th>
                    <td className={cell}>{row.overs}</td>
                    <td className={cell}>{row.maidens}</td>
                    <td className={cell}>{row.runs}</td>
                    <td className={`${cell} text-base font-bold`}>{row.wickets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
    </div>
  );
}

const RESULT: Record<string, string> = { W: "won", L: "lost", T: "tied" };
export function Form({ form }: { form: string[] }) {
  return (
    <span
      className="flex gap-1"
      role="img"
      aria-label={`Last matches: ${form.map((each) => RESULT[each]).join(", ")}`}
    >
      {form.map((each, index) => (
        <span
          key={index}
          className={`grid size-5 place-items-center rounded-full text-[0.65rem] font-bold ${each === "W" ? "bg-chalk text-night" : "bg-board text-chalk"}`}
        >
          {each}
        </span>
      ))}
    </span>
  );
}

/** The best comes first and large, and a bar behind each name shows the distance to it. */
export function RankList(props: {
  rows: {
    key: string;
    href: string;
    name: string;
    note: string;
    color: string;
    value: number;
    aside?: ReactNode;
  }[];
  unit: string;
  /** Where the bars start. */
  from?: number;
}) {
  const { from = 0 } = props;
  const most = Math.max(1, ...props.rows.map((row) => row.value - from));
  return (
    <ol className="grid gap-1">
      {props.rows.map((row, index) => (
        <li key={row.key}>
          <Link
            href={row.href}
            className={`relative flex items-center gap-3 overflow-hidden rounded-xl bg-pitch px-3 hover:bg-board focus-visible:-outline-offset-3 ${index === 0 ? "min-h-18" : "min-h-13"}`}
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 opacity-25"
              style={{ width: `${(Math.max(0, row.value - from) / most) * 100}%`, background: row.color }}
            />
            <span
              className={`numeric relative w-6 shrink-0 text-center ${index === 0 ? "loud text-3xl text-lamp" : "font-bold text-dust"}`}
            >
              {index + 1}
            </span>
            <span className="relative min-w-0 flex-1">
              <span className={`block truncate ${index === 0 ? "loud text-xl" : "font-semibold"}`}>
                {row.name}
              </span>
              <span className="block truncate text-xs text-dust">{row.note}</span>
            </span>
            {row.aside && <span className="relative max-[400px]:hidden">{row.aside}</span>}
            <span className="numeric relative shrink-0">
              <b className={index === 0 ? "loud text-3xl text-lamp" : "text-lg"}>{row.value}</b>
              <span className="sr-only"> {props.unit}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-pitch p-5 text-dust">{children}</p>;
}
