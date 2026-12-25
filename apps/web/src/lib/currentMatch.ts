import { DEMO_MATCH, MATCHES, pathOf, type MatchInfo } from "@krikbuzz/shared";

/** The match whose page is at this address, or null when there is none. */
export const matchAt = (path: string): MatchInfo | null =>
  MATCHES.find((match) => pathOf(match.id) === path.replace(/(.)\/$/, "$1")) ?? null;

/** Pages that tell the story of one match, such as /what-if/ind-sa-2024. */
export interface StoryRoute {
  page: "what-if" | "highlights";
  match: MatchInfo;
}
/** Without a match in the address, the final that everybody has an opinion on. */
const FAVOURITE = MATCHES[1]!;

export function storyAt(path: string): StoryRoute | null {
  const [, page, id, ...rest] = path.replace(/(.)\/$/, "$1").split("/");
  if ((page !== "what-if" && page !== "highlights") || rest.length > 0) return null;
  const match = id === undefined ? FAVOURITE : MATCHES.find((each) => each.id === id);
  return match ? { page, match } : null;
}

/**
 * The match of this page. A link to another match loads a new page, so everything that a page keeps in
 * memory belongs to one match. Tests run outside a browser, where there is no address.
 */
const path = "location" in globalThis ? location.pathname : "/";
export const MATCH = storyAt(path)?.match ?? matchAt(path) ?? DEMO_MATCH;
