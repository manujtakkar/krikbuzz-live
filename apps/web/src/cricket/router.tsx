import { useEffect, useState, type AnchorHTMLAttributes } from "react";
import { Store, useStore } from "../lib/store";

/** The pages about real cricket. Between them only the content changes, and the page does not load again. */
const PAGES = ["matches", "series", "stats", "players", "teams", "games", "search"] as const;
export interface Route {
  page: (typeof PAGES)[number];
  id: string | null;
}

/** Null when this address belongs to another part of the app. */
export function routeAt(path: string): Route | null {
  const [, name, id, ...rest] = path.replace(/(.)\/$/, "$1").split("/");
  const page = PAGES.find((each) => each === name);
  if (!page || rest.length > 0) return null;
  const needsId = page !== "matches" && page !== "stats" && page !== "search";
  if (needsId && !id) return null;
  try {
    return { page, id: id ? decodeURIComponent(id) : null };
  } catch {
    return null;
  }
}

const pathStore = new Store("location" in globalThis ? location.pathname : "/");
if ("window" in globalThis) window.addEventListener("popstate", () => pathStore.set(location.pathname));
export const usePath = () => useStore(pathStore);

function go(path: string): void {
  if (path === location.pathname) return window.scrollTo({ top: 0 });
  history.pushState(null, "", path);
  pathStore.set(path);
  window.scrollTo({ top: 0 });
}

/** A normal link, so it can be copied and opened in a new tab. A plain click stays in this page. */
export function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        const isPlain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button);
        if (!isPlain || !routeAt(href)) return;
        event.preventDefault();
        go(href);
      }}
    />
  );
}

/** Answers of this visit. They make the way back instant, at the place where the fan was. */
const answers = new Map<string, unknown>();

export interface Loaded<T> {
  data: T | null;
  error: unknown;
  retry(): void;
}

/** Loads something for a page, and again every `everyMs` while the page is in view. */
export function useLoad<T>(key: string, load: () => Promise<T>, everyMs = 0): Loaded<T> {
  const [state, setState] = useState<{ key: string; error: unknown }>({ key, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isGone = false;
    const run = () => {
      if (document.hidden) return;
      load().then(
        (data) => {
          answers.set(key, data);
          if (!isGone) setState({ key, error: null });
        },
        (error: unknown) => !isGone && setState({ key, error }),
      );
    };
    run();
    const timer = everyMs > 0 ? setInterval(run, everyMs) : undefined;
    return () => {
      isGone = true;
      clearInterval(timer);
    };
    // `load` is a new function on every render. The key says what it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, everyMs]);
  return {
    data: (answers.get(key) as T | undefined) ?? null,
    error: state.key === key ? state.error : null,
    retry: () => {
      setState({ key, error: null });
      setAttempt((last) => last + 1);
    },
  };
}
