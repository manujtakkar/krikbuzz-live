import { useLayoutEffect, useRef } from "react";
import { LESS_MOTION } from "../lib/media";
import { effectsSetting } from "./setting";

/** Lets the rows of a table glide to their new places. A row needs `data-row`, an id that stays the same. */
export function useGlide(rowIds: string[]) {
  const body = useRef<HTMLTableSectionElement>(null);
  const places = useRef(new Map<string, number>());
  const order = rowIds.join();
  useLayoutEffect(() => {
    const rows = [...body.current!.rows];
    const before = places.current;
    places.current = new Map(rows.map((row) => [row.dataset.row!, row.offsetTop]));
    // The first list is the one that was loaded, so nobody has moved yet.
    if (before.size === 0 || !effectsSetting.get() || window.matchMedia(LESS_MOTION).matches) return;
    const bottom = Math.max(...before.values());
    for (const row of rows) {
      // Somebody new climbs up from the last place.
      const distance = (before.get(row.dataset.row!) ?? bottom) - row.offsetTop;
      if (distance === 0) continue;
      row.animate(
        { transform: [`translateY(${distance}px)`, "none"] },
        { duration: 900, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
      );
    }
  }, [order]);
  return body;
}
