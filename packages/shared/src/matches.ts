import { DEMO_TEAMS, type Player, type Team } from "./teams";

/** What never changes about a match. Its score is in `MatchState`. */
export interface MatchInfo {
  id: string;
  title: string;
  teams: readonly [Team, Team];
}

/** The match that is always live. Its teams and players are invented. */
export const DEMO_MATCH: MatchInfo = {
  id: "demo",
  title: "Floodlit T20: Lynx v Herons",
  teams: DEMO_TEAMS,
};

/** Every match in the app, in the order in which it is listed. */
export const MATCHES: readonly MatchInfo[] = [DEMO_MATCH];

// Ids of teams and players are unique over all matches, so an id alone is enough to find them.
const matchesByTeam = new Map(MATCHES.flatMap((match) => match.teams.map((team) => [team.id, match])));
const playersById = new Map(
  MATCHES.flatMap((match) => match.teams.flatMap((team) => team.players)).map((each) => [each.id, each]),
);

export function getPlayer(id: string): Player {
  const player = playersById.get(id);
  if (!player) throw new Error(`Unknown player: ${id}`);
  return player;
}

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
