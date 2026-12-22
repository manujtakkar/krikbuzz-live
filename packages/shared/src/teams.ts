/** Two invented teams. Every first name and surname is unique so text can be checked against them. */

export interface Player {
  id: string;
  name: string;
  /** Surname, used where space is tight. */
  shortName: string;
  role: "batter" | "keeper" | "allrounder" | "bowler";
}

export interface Team {
  id: string;
  name: string;
  code: string;
  players: Player[];
}

function squad(prefix: string, names: [string, Player["role"]][]): Player[] {
  return names.map(([name, role], index) => ({
    id: `${prefix}-${index + 1}`,
    name,
    shortName: name.split(" ").at(-1)!,
    role,
  }));
}

/** Batting order is array order. Players 6 to 11 bowl, which gives six bowlers with four overs each. */
export const TEAMS: readonly [Team, Team] = [
  {
    id: "lcl",
    name: "Lantern City Lynx",
    code: "LCL",
    players: squad("lcl", [
      ["Ishvar Talekar", "batter"],
      ["Devan Morwal", "batter"],
      ["Kabir Zaveri", "batter"],
      ["Neelan Achari", "keeper"],
      ["Tanish Goradia", "batter"],
      ["Samar Dhunna", "allrounder"],
      ["Omkar Paldhe", "allrounder"],
      ["Jatin Revankar", "bowler"],
      ["Yuvan Kesarwal", "bowler"],
      ["Farid Mominkar", "bowler"],
      ["Arjav Lokhil", "bowler"],
    ]),
  },
  {
    id: "hbh",
    name: "Harbour Herons",
    code: "HBH",
    players: squad("hbh", [
      ["Nikhil Barodkar", "batter"],
      ["Pranav Sohalia", "batter"],
      ["Zubin Katrak", "keeper"],
      ["Adil Merchanti", "batter"],
      ["Vihaan Tolani", "batter"],
      ["Manav Chitrakar", "allrounder"],
      ["Gautam Rindani", "allrounder"],
      ["Imran Qasbati", "bowler"],
      ["Lakshan Devrukh", "bowler"],
      ["Eshan Bhotkar", "bowler"],
      ["Nakul Sardeshi", "bowler"],
    ]),
  },
];

export const ALL_PLAYERS: readonly Player[] = TEAMS.flatMap((team) => team.players);
const playersById = new Map(ALL_PLAYERS.map((player) => [player.id, player]));

export function getPlayer(id: string): Player {
  const player = playersById.get(id);
  if (!player) throw new Error(`Unknown player: ${id}`);
  return player;
}

export function getTeam(id: string): Team {
  const team = TEAMS.find((candidate) => candidate.id === id);
  if (!team) throw new Error(`Unknown team: ${id}`);
  return team;
}

export function otherTeam(id: string): Team {
  return TEAMS[0].id === id ? TEAMS[1] : TEAMS[0];
}
