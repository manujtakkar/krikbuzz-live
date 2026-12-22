import { saveSession, loginPrompt, sessionStore } from "../lib/session";
import type { ConnectionStatus } from "../lib/matchFeed";
import { useStore } from "../lib/store";
import { WicketAlerts } from "./WicketAlerts";

const STATUS: Record<ConnectionStatus, { text: string; dot: string }> = {
  loading: { text: "Connecting", dot: "bg-dust" },
  live: { text: "Live", dot: "bg-cherry-light" },
  "catching-up": { text: "Catching up", dot: "bg-lamp" },
  delayed: { text: "Delayed", dot: "bg-lamp" },
  reconnecting: { text: "Reconnecting", dot: "bg-lamp" },
  offline: { text: "Offline", dot: "bg-dust" },
};

export function Header({ status }: { status: ConnectionStatus }) {
  const session = useStore(sessionStore);
  const { text, dot } = STATUS[status];
  return (
    <header className="flex items-center justify-between gap-2 px-3 py-1.5 sideways:py-0 lg:px-0 lg:py-4">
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
