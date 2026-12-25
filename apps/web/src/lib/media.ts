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

/** Here the ground stands beside the tabs instead of inside the Live tab: big screens, and phones held sideways. */
export const TWO_COLUMNS = "(min-width: 1024px), (min-width: 560px) and (max-height: 500px)";
export const LESS_MOTION = "(prefers-reduced-motion: reduce)";
/** A phone or tablet held upright. A computer with a tall window is not one. */
export const HELD_UPRIGHT = "(orientation: portrait) and (pointer: coarse)";
