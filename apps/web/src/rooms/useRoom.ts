import { useCallback, useEffect, useState } from "react";
import type { Room } from "@krikbuzz/shared";
import { api, ApiError } from "../lib/api";

/**
 * Keeps a room up to date. It asks every few seconds, and at once when `news` changes, which is the end of
 * an over. That is enough for a ranking, and it costs the match itself nothing.
 */
export function useRoom(code: string | null, everyMs: number, news: unknown = null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(() => {
    if (!code) return;
    api.room(code).then(
      (answer) => {
        setRoom(answer.room);
        setError(null);
      },
      (problem: unknown) => problem instanceof ApiError && setError(problem),
    );
  }, [code]);

  useEffect(() => {
    load();
    const timer = setInterval(() => !document.hidden && load(), everyMs);
    return () => clearInterval(timer);
  }, [load, everyMs, news]);

  const isThis = room?.code === code;
  return { room: isThis ? room : null, error, setRoom, load };
}
