import { MATCH } from "../lib/currentMatch";
import type { ConnectionStatus, FeedView } from "../lib/matchFeed";
import { loginPrompt, saveSession, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { MatchList } from "./MatchList";
import { WicketAlerts } from "./WicketAlerts";

const STATUS: Record<ConnectionStatus, { text: string; dot: string }> = {
  loading: { text: "Connecting", dot: "bg-dust" },
  live: { text: MATCH.record ? "Replay" : "Live", dot: "bg-cherry-light" },
  "catching-up": { text: "Catching up", dot: "bg-lamp" },
  delayed: { text: "Delayed", dot: "bg-lamp" },
  reconnecting: { text: "Reconnecting", dot: "bg-lamp" },
  offline: { text: "Offline", dot: "bg-dust" },
};

export function Header({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const { text, dot } = STATUS[view.status];
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 pt-1.5 sideways:flex-nowrap sideways:gap-x-4 sideways:py-1 lg:flex-nowrap lg:gap-x-6 lg:px-0 lg:py-3">
      {/* On phones the status goes below the name, because "Reconnecting" does not fit beside it. */}
      <div className="sm:flex sm:items-center sm:gap-2.5">
        <h1 className="font-board text-xl leading-none font-extrabold whitespace-nowrap lg:text-3xl">
          Krikbuzz Live
        </h1>
        <p
          className="flex items-center gap-1.5 text-xs whitespace-nowrap sm:text-sm"
          data-testid="connection"
        >
          <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
          {text}
        </p>
      </div>
      {/* A row of its own on phones. In the middle of the header where the screen is wide. */}
      <MatchList
        feed={view.feed}
        isOffline={view.status === "offline"}
        className="order-last -mx-3 w-[calc(100%+1.5rem)] sideways:order-none sideways:mx-0 sideways:w-auto sideways:min-w-0 sideways:flex-1 lg:order-none lg:mx-0 lg:w-auto lg:min-w-0 lg:flex-1"
      />
      <div className="flex shrink-0 items-center gap-1">
        <a
          href="/proof"
          className="grid min-h-9 items-center rounded px-2 text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline"
        >
          <span>
            Test it<span className="max-sm:sr-only"> yourself</span>
          </span>
        </a>
        <WicketAlerts />
        {session ? (
          <button
            className="min-h-9 rounded px-2 text-sm font-medium underline-offset-4 hover:underline"
            onClick={() => saveSession(null)}
          >
            Log out<span className="sr-only"> {session.user.name}</span>
          </button>
        ) : (
          <button
            className="min-h-9 rounded px-2 text-sm font-medium text-lamp underline-offset-4 hover:underline"
            onClick={() => loginPrompt.set("Predict overs, chat and ask questions.")}
          >
            Log in
          </button>
        )}
      </div>
    </header>
  );
}
