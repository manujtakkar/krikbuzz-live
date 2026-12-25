import { REAL_MATCHES } from "./realMatches";
import { DEMO_TEAMS, RETIRED_TEAMS, type Player, type Team } from "./teams";

/** What never changes about a match. Its score is in `MatchState`. */
export interface MatchInfo {
  id: string;
  title: string;
  teams: readonly [Team, Team];
  /** Set for a real match. It was played before, and the app plays it again. */
  record: MatchRecord | null;
}

export interface MatchRecord {
  event: string;
  /** The day it was played, such as 2024-06-29. */
  date: string;
  place: string;
}

/** The match that is always live. Its players are real, and every ball of it is simulated. */
export const DEMO_MATCH: MatchInfo = {
  id: "demo",
  title: "India v Australia",
  teams: DEMO_TEAMS,
  record: null,
};

/** Every match in the app, in the order in which it is listed. */
export const MATCHES: readonly MatchInfo[] = [DEMO_MATCH, ...REAL_MATCHES];

// Ids of teams and players are unique over all matches, so an id alone is enough to find them.
const KNOWN: readonly MatchInfo[] = [...MATCHES, { ...DEMO_MATCH, teams: RETIRED_TEAMS }];
const matchesByTeam = new Map(KNOWN.flatMap((match) => match.teams.map((team) => [team.id, match])));
const allPlayers = KNOWN.flatMap((match) => match.teams.flatMap((team) => team.players));
const playersById = new Map(allPlayers.map((player) => [player.id, player]));
const shortNames = new Map(allPlayers.map((player) => [player.name, player.shortName]));

/** "T20 World Cup final, 29 June 2024, Bridgetown" */
export function describeRecord({ event, date, place }: MatchRecord): string {
  const day = new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${event}, ${day}, ${place}`;
}

/** The page of a match on the website. */
export const pathOf = (id: string): string => (id === DEMO_MATCH.id ? "/" : `/m/${id}`);

export const findMatch = (id: string): MatchInfo | null => MATCHES.find((match) => match.id === id) ?? null;

export function getPlayer(id: string): Player {
  const player = playersById.get(id);
  if (!player) throw new Error(`Unknown player: ${id}`);
  return player;
}

/** "Virat Kohli" gives "Kohli". A player who is in several matches has the same short name in all of them. */
export const shortNameOf = (name: string): string => shortNames.get(name) ?? name;

/** The match in which this team plays. */
export function matchOfTeam(teamId: string): MatchInfo {
  const match = matchesByTeam.get(teamId);
  if (!match) throw new Error(`Unknown team: ${teamId}`);
  return match;
}

export function getTeam(id: string): Team {
  return matchOfTeam(id).teams.find((team) => team.id === id)!;
}

export function otherTeam(id: string): Team {
  return matchOfTeam(id).teams.find((team) => team.id !== id)!;
}
