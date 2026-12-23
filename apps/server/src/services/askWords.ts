import { z } from "zod";
import { matchOfTeam, type InningsState, type MatchState, type Player, type Team } from "@krikbuzz/shared";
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

/** The names and the background of the match that this score belongs to. */
export const infoOf = (state: MatchState) => matchOfTeam(state.innings[0]!.battingTeamId);
export const teamsOf = (state: MatchState) => infoOf(state).teams;

/** " how many runs did de kock make ": only words, each with a space on both sides. */
const plain = (text: string) => ` ${(text.toLowerCase().match(/[a-z]+/g) ?? []).join(" ")} `;

/**
 * Every player of this match who is named in the text. The full name counts most, then the short one,
 * then any part of it. So "Mitchell Santner" is not also Daryl Mitchell, and "Yadav" can be two players.
 */
export function findPlayers(text: string, state: MatchState): Player[] {
  const players = teamsOf(state).flatMap((team) => team.players);
  const found = new Set<Player>();
  let rest = plain(text);
  for (const namesOf of [
    ({ name }: Player) => [name],
    ({ shortName }: Player) => [shortName],
    ({ name }: Player) => name.split(" "),
  ]) {
    const all = players.flatMap((player) => namesOf(player).map((name) => ({ player, name: plain(name) })));
    const here = all.filter(({ name }) => rest.includes(name));
    for (const { player } of here) found.add(player);
    for (const { name } of here) rest = rest.replaceAll(name, " ");
  }
  return players.filter((player) => found.has(player));
}

/** Finds a team by its code or by the last word of its name: "Lynx" or "Herons". */
export function findTeam(text: string, state: MatchState): Team | null {
  const words = plain(text);
  return (
    teamsOf(state).find(({ name, code }) =>
      [code, name.split(" ").at(-1)!].some((word) => words.includes(plain(word))),
    ) ?? null
  );
}

/** Every word in the names of this match's teams and players. */
export function nameWords(state: MatchState): Set<string> {
  const names = teamsOf(state).flatMap(({ name, code, players }) => [
    name,
    code,
    ...players.map((player) => player.name),
  ]);
  return new Set(plain(names.join(" ")).trim().split(" "));
}

// The arguments that many functions share. Numbers may arrive as text, because a model wrote them. Whether
// a name belongs to this match is checked in `runAskFunction`.
export const playerName = z.string();
export const overNumber = z.coerce.number().int().min(1).max(20);
export const scope = {
  innings: z.coerce
    .number()
    .pipe(z.literal([1, 2]))
    .optional(),
  team: z.string().optional(),
};
export type Scope = z.output<z.ZodObject<typeof scope>>;

/** The innings a question is about. A team means the innings in which it bats, or bowls. */
export function inningsOf(
  state: MatchState,
  { innings, team }: Scope,
  side: "batting" | "bowling" = "batting",
): InningsState[] {
  const teamId = team && findTeam(team, state)?.id;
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
