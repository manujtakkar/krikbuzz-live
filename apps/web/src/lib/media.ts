import { useSyncExternalStore } from "react";

/** True while the media query matches. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** From this width, the ground stands beside the tabs instead of inside the Live tab. */
export const WIDE = "(min-width: 1024px)";
export const LESS_MOTION = "(prefers-reduced-motion: reduce)";
