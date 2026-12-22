import { z } from "zod";
import { ALL_PLAYERS, TEAMS, type InningsState, type MatchState } from "@krikbuzz/shared";
import type { Db } from "../db/client";
import type { MatchRow } from "./matches";

/** What every Ask function may read: the scorecard, and through `db` the balls of this match. */
export interface Context {
  db: Db;
  match: MatchRow;
  state: MatchState;
}

/** The answer when a question is about overs or an innings still to come. */
export const NOT_YET = "That part of the match has not been played yet.";

/** Every player whose first name or surname is in the text. No two players share either. */
export function findPlayers(text: string) {
  const words = wordsIn(text);
  return ALL_PLAYERS.filter((each) =>
    each.name
      .toLowerCase()
      .split(" ")
      .some((part) => words.has(part)),
  );
}

/** Finds a team by its code or by the last word of its name: "Lynx" or "Herons". */
export function findTeam(text: string) {
  const words = wordsIn(text);
  return (
    TEAMS.find(({ name, code }) =>
      [code, name.split(" ").at(-1)!].some((word) => words.has(word.toLowerCase())),
    ) ?? null
  );
}

const wordsIn = (text: string) => new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);

// The arguments that many functions share. Numbers may arrive as text, because a model wrote them.
export const playerName = z.string().refine((name) => findPlayers(name).length > 0, "is not in this match");
export const overNumber = z.coerce.number().int().min(1).max(20);
export const scope = {
  innings: z.coerce
    .number()
    .pipe(z.literal([1, 2]))
    .optional(),
  team: z
    .string()
    .refine((name) => findTeam(name) !== null, "is not in this match")
    .optional(),
};
export type Scope = z.output<z.ZodObject<typeof scope>>;

/** The innings a question is about. A team means the innings in which it bats, or bowls. */
export function inningsOf(
  state: MatchState,
  { innings, team }: Scope,
  side: "batting" | "bowling" = "batting",
): InningsState[] {
  const teamId = team && findTeam(team)?.id;
  return state.innings.filter(
    (each) => (!innings || each.number === innings) && (!teamId || each[`${side}TeamId`] === teamId),
  );
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "A", "A and B" or "A, B and C". */
export function listOf(names: string[]): string {
  return names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
