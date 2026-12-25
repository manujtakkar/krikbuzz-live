import { useEffect, useMemo } from "react";
import type { Room } from "@krikbuzz/shared";
import { EffectsLayer } from "../components/EffectsLayer";
import { Scoreboard } from "../components/Scoreboard";
import { Stadium } from "../components/Stadium";
import { useGlide } from "../effects/glide";
import { bandText } from "../lib/match";
import { matchFeed, type FeedView } from "../lib/matchFeed";
import { qrCode } from "../lib/qr";
import { useSettled } from "../lib/settled";
import { useStore } from "../lib/store";
import { useRoom } from "./useRoom";

/** As many names as a projector shows in letters that the last row can read. */
const SHOWN = 8;

/** For the projector: the match, the code to join, and the ranking, which moves after every over. */
export default function RoomScreen({ code }: { code: string }) {
  const live = useStore(matchFeed);
  const view = useSettled(live, true);
  const { room, error } = useRoom(code, 2_000, view.feed.lastResult);
  useEffect(() => matchFeed.start(), []);
  useEffect(() => {
    document.title = `Room ${code} | Krikbuzz Live`;
  }, [code]);
  return (
    <main className="isolate grid min-h-dvh gap-4 overflow-x-clip p-4 lg:h-dvh lg:grid-cols-[minmax(0,1fr)_24rem] lg:p-5 2xl:grid-cols-[minmax(0,1fr)_30rem]">
      <div className="flex min-h-0 flex-col gap-3">
        <Scoreboard view={view} />
        <Stadium view={live} snapshot={view.feed.snapshot} className="flex min-h-0 flex-1 flex-col" />
      </div>
      <aside
        aria-label="The room"
        className="flex min-h-0 flex-col gap-4 rounded-3xl bg-night p-5 max-lg:order-first"
      >
        <Invitation code={code} />
        {room ? (
          <>
            <NextOver room={room} view={view} />
            <Ranking room={room} />
          </>
        ) : (
          <p role="status" className="text-lg text-dust">
            {error ? error.message : "Loading the room…"}
          </p>
        )}
      </aside>
      <EffectsLayer isSmall={false} />
    </main>
  );
}

function Invitation({ code }: { code: string }) {
  const link = `${location.origin}/room/${code}`;
  return (
    <div className="flex items-center gap-4">
      <QrCode text={link} label={`QR code for ${link}`} />
      <div className="min-w-0">
        <h1 className="text-lg leading-tight font-semibold">Scan to play</h1>
        <p className="mt-1 text-sm leading-snug break-words text-dust">
          or open <span className="text-chalk">{location.host}/room</span> and type
        </p>
        <p className="mt-1 font-board text-4xl leading-none font-extrabold tracking-[0.08em] text-lamp">
          {code}
        </p>
      </div>
    </div>
  );
}

function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const grid = qrCode(text);
    const dark = grid.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])));
    return { path: dark.join(""), size: grid.length };
  }, [text]);
  return (
    // White with a wide border, because many cameras do not read a light code on a dark page.
    <svg
      role="img"
      aria-label={label}
      viewBox={`-3 -3 ${size + 6} ${size + 6}`}
      shapeRendering="crispEdges"
      className="size-44 shrink-0 rounded-2xl bg-white 2xl:size-56"
    >
      <path d={path} fill="#000" />
    </svg>
  );
}

function NextOver({ room, view }: { room: Room; view: FeedView }) {
  const { next, ranking } = room;
  const { lastResult } = view.feed;
  return (
    <div className="grid gap-1 rounded-2xl bg-pitch p-4">
      {next ? (
        <p className="numeric text-xl font-semibold">
          Over {next.over}: {next.called.length} of {ranking.length} have predicted
        </p>
      ) : (
        <p className="text-xl font-semibold">The next match starts now</p>
      )}
      <p className="numeric text-dust">
        {lastResult
          ? `Over ${lastResult.over} went for ${lastResult.runs}, in the ${bandText(lastResult.bucket)} band.`
          : "Exact band 10 points, next band 3."}
      </p>
    </div>
  );
}

function Ranking({ room }: { room: Room }) {
  const top = room.ranking.slice(0, SHOWN);
  const list = useGlide<HTMLOListElement>(top.map((each) => each.userId));
  const others = room.ranking.length - top.length;
  if (top.length === 0)
    return <p className="text-lg text-dust">Nobody is here yet. Scan the code to be first.</p>;
  const called = new Set(room.next?.called);
  return (
    <div className="min-h-0 flex-1 overflow-hidden">
      <ol ref={list} aria-label="Ranking" className="numeric grid gap-1.5">
        {top.map(({ userId, rank, name, points }) => (
          <li
            key={userId}
            data-row={userId}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xl ${rank === 1 && points > 0 ? "bg-lamp font-bold text-night" : "bg-board-dark"}`}
          >
            <span className="w-7 font-board font-extrabold">{rank}</span>
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {called.has(userId) && (
              <span className="text-base">
                <span aria-hidden="true">✓</span>
                <span className="sr-only">has predicted</span>
              </span>
            )}
            <span className="font-board font-extrabold">{points}</span>
          </li>
        ))}
      </ol>
      {others > 0 && <p className="mt-2 text-dust">and {others} more</p>}
    </div>
  );
}
