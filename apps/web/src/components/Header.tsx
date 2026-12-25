import { MATCH } from "../lib/currentMatch";
import type { ConnectionStatus, FeedView } from "../lib/matchFeed";
import { MatchPicker } from "./MatchPicker";
import { Menu } from "./Menu";

const STATUS: Record<ConnectionStatus, { text: string; dot: string }> = {
  loading: { text: "Connecting", dot: "bg-dust" },
  live: { text: MATCH.record ? "Replay" : "Live", dot: "bg-ball" },
  "catching-up": { text: "Catching up", dot: "bg-lamp" },
  delayed: { text: "Delayed", dot: "bg-lamp" },
  reconnecting: { text: "Reconnecting", dot: "bg-lamp" },
  offline: { text: "Offline", dot: "bg-dust" },
};

export function Header({ view }: { view: FeedView }) {
  const { text, dot } = STATUS[view.status];
  const watching = view.feed.crowd?.watching ?? 1;
  return (
    <header className="flex items-center justify-between gap-3 bg-night px-4 max-[359px]:gap-1 max-[359px]:px-3 py-2 sideways:py-1 lg:mt-3 lg:mb-3 lg:rounded-3xl lg:px-6 lg:py-3">
      <div className="min-w-0">
        <h1 className="loud text-xl leading-tight max-[359px]:text-base whitespace-nowrap [font-stretch:104%] lg:text-2xl lg:[font-stretch:118%]">
          Krikbuzz Live
        </h1>
        <div className="numeric flex items-center gap-1.5 text-xs whitespace-nowrap text-dust lg:text-sm">
          <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
          <p data-testid="connection" className="font-semibold">
            {text}
          </p>
          {view.status === "live" && (
            <>
              <span aria-hidden="true">·</span>
              <p>{watching} watching</p>
            </>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <MatchPicker feed={view.feed} isOffline={view.status === "offline"} />
        <Menu />
      </div>
    </header>
  );
}
