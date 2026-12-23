import { useEffect, useState } from "react";
import { ApiError } from "../lib/api";
import type { ConnectionStatus } from "../lib/matchFeed";

/** One way to show loading, empty and error states, so every tab behaves the same. */
export function Notice({ children, onRetry }: { children: React.ReactNode; onRetry?: () => void }) {
  return (
    <div className="grid justify-items-center gap-3 px-4 py-10 text-center text-dust">
      <p>{children}</p>
      {onRetry && (
        <button className="btn btn-quiet" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** For a tab that has no match data yet: says why it is empty and what happens next. */
export function NoMatchYet({ status, what }: { status: ConnectionStatus; what: string }) {
  if (status === "offline") {
    return <Notice>You are offline. The {what} will appear here when you are back online.</Notice>;
  }
  if (status === "reconnecting") return <Notice>The {what} could not be loaded. Trying again…</Notice>;
  return <Notice>Loading the {what}…</Notice>;
}

export function FormError({ message }: { message: string | null }) {
  // The element is always present, so screen readers announce text that appears in it.
  return (
    <p role="alert" className={message ? "py-1 text-sm font-medium text-cherry-light" : "sr-only"}>
      {message}
    </p>
  );
}

/** Turns errors into text, and counts down after a 429 until sending is allowed again. */
export function useRequestError() {
  const [message, setMessage] = useState<string | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((seconds) => seconds - 1), 1_000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  return {
    isWaiting: waitSeconds > 0,
    text: waitSeconds > 0 ? `${message} Wait ${waitSeconds} s.` : message,
    clear: () => {
      setMessage(null);
      setWaitSeconds(0);
    },
    show: (error: unknown) => {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Try again.");
      setWaitSeconds(error instanceof ApiError && error.status === 429 ? (error.retryAfter ?? 5) : 0);
    },
  };
}
