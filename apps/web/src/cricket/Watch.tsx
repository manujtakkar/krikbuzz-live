import { useState } from "react";
import type { MatchVideo } from "@krikbuzz/shared";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

/** The services that show most cricket in India. Who has which series changes, so the page does not guess. */
const SERVICES = [
  { name: "JioHotstar", href: "https://www.hotstar.com/in" },
  { name: "Sony LIV", href: "https://www.sonyliv.com" },
  { name: "FanCode", href: "https://www.fancode.com" },
  { name: "ICC.tv", href: "https://www.icc.tv" },
];

/**
 * Live pictures belong to the broadcaster of a match. So we show YouTube's own player when there is an official
 * stream, and otherwise the way to the services that have the rights. We never relay a broadcast.
 */
export function Watch({ matchId, video: loaded }: { matchId: string; video: MatchVideo | null }) {
  const session = useStore(sessionStore);
  const [changed, setChanged] = useState<{ video: MatchVideo | null } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const video = changed ? changed.video : loaded;
  return (
    <section aria-label="Watch" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {video &&
        (isPlaying ? (
          <iframe
            className="aspect-video w-full rounded-3xl bg-plate"
            src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1&playsinline=1`}
            title={video.title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            // YouTube refuses to play for a page that does not say who it is.
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            onClick={() => setIsPlaying(true)}
            className="flex items-center gap-4 rounded-3xl bg-pitch p-4 text-left hover:bg-board"
          >
            <span className="grid size-14 shrink-0 place-content-center rounded-full bg-ball text-night">
              <svg viewBox="0 0 20 20" className="size-7" fill="currentColor" aria-hidden="true">
                <path d="M6.500 4v12l10-6z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">Watch the official stream</span>
              <span className="block truncate text-sm text-dust">
                {video.title}, by {video.channel} on YouTube
              </span>
            </span>
          </button>
        ))}
      {!video && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-dust">
          In India, check if it is on
          {SERVICES.map(({ name, href }) => (
            <a
              key={name}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="grid min-h-9 place-content-center rounded-full bg-pitch px-3 font-semibold text-chalk hover:bg-board"
            >
              {name}
            </a>
          ))}
          <span className="basis-full">
            Not every match is shown, and the rights differ from series to series.
          </span>
        </p>
      )}
      {session?.user.role === "admin" && (
        <VideoForm
          matchId={matchId}
          hasVideo={video !== null}
          onChange={(next) => {
            setChanged({ video: next });
            setIsPlaying(false);
          }}
        />
      )}
    </section>
  );
}

/** Hidden from fans here, and refused for fans by the server. */
function VideoForm(props: { matchId: string; hasVideo: boolean; onChange(video: MatchVideo | null): void }) {
  const { matchId, hasVideo, onChange } = props;
  const [url, setUrl] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();
  async function save(next: string | null) {
    setIsBusy(true);
    error.clear();
    try {
      onChange((await api.setVideo(matchId, next)).video);
      setUrl("");
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }
  return (
    <form
      className="grid gap-2 rounded-2xl border border-dashed border-lamp p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save(url);
      }}
    >
      <label className="grid gap-1">
        <span className="font-semibold">Official stream (admin)</span>
        <span className="text-sm text-dust">
          A YouTube link from the board or the broadcaster of this match. Never a copy by somebody else.
        </span>
        <input
          className="field"
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
        />
      </label>
      <div className="flex gap-2">
        <button className="btn" disabled={isBusy}>
          Show it here
        </button>
        {hasVideo && (
          <button type="button" className="btn btn-quiet" disabled={isBusy} onClick={() => void save(null)}>
            Take it away
          </button>
        )}
      </div>
      <FormError message={error.text} />
    </form>
  );
}
