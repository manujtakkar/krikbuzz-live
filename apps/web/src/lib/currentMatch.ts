import { DEMO_MATCH, MATCHES, pathOf, type MatchInfo } from "@krikbuzz/shared";

/** The match whose page is at this address, or null when there is none. */
export const matchAt = (path: string): MatchInfo | null =>
  MATCHES.find((match) => pathOf(match.id) === path.replace(/(.)\/$/, "$1")) ?? null;

/**
 * The match of this page. A link to another match loads a new page, so everything that a page keeps in
 * memory belongs to one match. Tests run outside a browser, where there is no address.
 */
export const MATCH = matchAt("location" in globalThis ? location.pathname : "/") ?? DEMO_MATCH;
