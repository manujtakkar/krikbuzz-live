import { useEffect, useState } from "react";
import { REACTIONS, type Reaction, type ReactionCounts } from "@krikbuzz/shared";
import { effects } from "../effects/manager";
import { matchFeed } from "../lib/matchFeed";
import { loudness, LOOKS } from "../lib/reactions";

/** One tap tells everybody what this fan feels. It needs no account. */
export function ReactionButtons({ isDisabled }: { isDisabled: boolean }) {
  function react(reaction: Reaction, button: HTMLElement) {
    if (matchFeed.react(reaction)) effects.showMine(reaction, button);
  }
  return (
    <div role="group" aria-label="React" className="contents">
      {REACTIONS.map((reaction) => (
        <button
          key={reaction}
          disabled={isDisabled}
          aria-label={LOOKS[reaction].name}
          onClick={(event) => react(reaction, event.currentTarget)}
          className="grid h-10 min-w-0 flex-1 place-items-center rounded-full bg-board text-xl leading-none transition-transform not-disabled:hover:bg-line active:scale-90 disabled:opacity-50 sideways:h-8 lg:max-w-12"
        >
          <span aria-hidden="true">{LOOKS[reaction].emoji}</span>
        </button>
      ))}
    </div>
  );
}

const BARS = 8;
/** The server sends the reactions once a second, and nothing when there are none. */
const QUIET_AFTER_MS = 1_300;

/** How loud the crowd is right now. A picture only, so screen readers skip it. */
export function NoiseMeter({ watching }: { watching: number }) {
  const [counts, setCounts] = useState<ReactionCounts>({});
  const level = loudness(counts, watching);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = matchFeed.onLive((message) => {
      if (message.type !== "reactions") return;
      setCounts(message.counts);
      clearTimeout(timer);
      timer = setTimeout(() => setCounts({}), QUIET_AFTER_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);

  return (
    <span
      aria-hidden="true"
      data-testid="noise"
      data-level={level.toFixed(2)}
      className="flex items-end gap-2"
    >
      Noise
      <span className="flex h-4 items-end gap-0.5">
        {Array.from({ length: BARS }, (_, bar) => (
          <span
            key={bar}
            className={`w-1 rounded-[1px] transition-colors duration-300 ${bar < level * BARS ? colorOf(bar) : "bg-line"}`}
            style={{ height: `${40 + (60 * (bar + 1)) / BARS}%` }}
          />
        ))}
      </span>
    </span>
  );
}

const colorOf = (bar: number) => (bar < 4 ? "bg-chalk" : bar < 6 ? "bg-lamp" : "bg-cherry-light");
