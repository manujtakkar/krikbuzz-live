export interface Player {
  id: string;
  name: string;
  /** What a commentator says, and what fits in a small space. No two players of a match share it. */
  shortName: string;
  /** The simulator needs to know who keeps wicket. */
  role?: "batter" | "keeper" | "allrounder" | "bowler";
}

export interface Team {
  id: string;
  name: string;
  code: string;
  players: Player[];
}

function squad(prefix: string, names: [string, NonNullable<Player["role"]>][]): Player[] {
  return names.map(([name, role], index) => ({
    id: `${prefix}-${index + 1}`,
    name,
    shortName: name.split(" ").at(-1)!,
    role,
  }));
}

/**
 * The two invented teams of the demo match. Batting order is array order. Players 6 to 11 bowl, which
 * gives six bowlers with four overs each.
 */
export const DEMO_TEAMS: readonly [Team, Team] = [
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
