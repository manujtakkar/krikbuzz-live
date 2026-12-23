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

/**
 * The words that the rules in `askRouter` understand, or may safely skip. One word more can turn a question
 * around ("Which bowler cried?"), so a question with any other word is left to the model.
 */
const KNOWN_WORDS = new Set(
  `a an the this that these those it its he she his her him they their them we us our i me my you your one ones
  who whom whose what which where when how many much few any anyone anybody anything someone somebody everyone each
  every all both other others more less times there here not no yes and or but so if than then as also only even really actually
  is are was were be been being has have had having do does did doing can could may please tell show give let know see hey hi
  of in on at by for from to with off up down out after before since during until between through towards against per about
  now right current currently just still yet already recently recent ago far latest last final next previous past today
  tonight live moment stage point halfway way end ended ending start started finish finished complete true correct
  match game innings inning over overs ball balls delivery deliveries run runs total target score scores scored scoring
  scorer scorers scorecard wicket wickets fell fall falls fallen lost lose lbw caught catch catches bowled stumped stumping
  stumpings outs dismissed dismissal dismissals boundary boundaries four fours six sixes single singles dot dots extra
  extras wide wides bye byes leg legs maiden maidens duck ducks half fifty fifties century centuries double hundred hundreds
  fifer fifers bat bats batted batting batter batters batsman batsmen bowl bowls bowler bowlers bowling strike striker rate
  rates economy economical figures spell taker partnership partnerships pair stand opener openers open opened opening
  powerplay power play middle death crease required require need needs needed asking chase chasing win wins won winning lead
  leads leading ahead behind top result summary compare comparison versus vs same team teams side sides player players
  man men take takes taken took get gets got getting hit hits hitting make makes made making reach reached face faced
  concede conceded leaked gave given giving away put add added came come going go went happen happened happening played
  playing plays most least fewest highest lowest biggest best better cheapest expensive area areas ground part direction
  shot shots cover covers fine square third mid midwicket long straight left remain remains remaining hand track big
  zero two three five seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty
  ne ka ki ke ko se mein hi bhi to ho tha thi hua hui hue raha rahi rahe kar karo gaya gaye gayi batao bata aur tak yaar bhai bro mate`.split(
    /\s+/,
  ),
);

/** "What's Zaveri's score?" is clear. "How many runs has Smith made?" is not, when no Smith is playing. */
export function knowsEveryWord(text: string, names: Set<string>): boolean {
  // Without the endings of "1st", "what's" and "didn't". Letters of every alphabet count.
  const words = text.replace(/n't\b|'\p{L}+/gu, "").match(/(?<![\d\p{L}])\p{L}+/gu) ?? [];
  return words.every((word) => names.has(word) || KNOWN_WORDS.has(word));
}

/** A name from the model. "Kabir Fernandes" is nobody here, although there is a Kabir. */
export function isPlayerHere(name: string, state: MatchState): boolean {
  const names = nameWords(state);
  const words = plain(name).trim().split(" ");
  return (
    findPlayers(name, state).length > 0 &&
    words.every((word) => names.has(word) || word === "and" || word.length === 1)
  );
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
