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

/** The last word of a name, or what commentators really say. */
const named = (team: Team, shortNames: string[]): Team => ({
  ...team,
  players: team.players.map((player, index) => ({ ...player, shortName: shortNames[index]! })),
});

/**
 * The two sides of the demo match, from the T20 squads that were named in November (Australia) and
 * December 2026 (India). The players are real and the match is simulated, and the app says so.
 * Batting order is array order. Players 6 to 11 bowl, which gives six bowlers with four overs each.
 * India comes second, because the second team of a match is drawn in blue.
 */
export const DEMO_TEAMS: readonly [Team, Team] = [
  named(
    {
      id: "aus",
      name: "Australia",
      code: "AUS",
      players: squad("aus", [
        ["Jake Fraser-McGurk", "batter"],
        ["Mitchell Marsh", "batter"],
        ["Mitch Owen", "batter"],
        ["Sam Harper", "keeper"],
        ["Tim David", "batter"],
        ["Jack Edwards", "allrounder"],
        ["Nikhil Chaudhary", "allrounder"],
        ["Ben Dwarshuis", "bowler"],
        ["Xavier Bartlett", "bowler"],
        ["Spencer Johnson", "bowler"],
        ["Adam Zampa", "bowler"],
      ]),
    },
    [
      "Fraser-McGurk",
      "Marsh",
      "Owen",
      "Harper",
      "David",
      "Edwards",
      "Chaudhary",
      "Dwarshuis",
      "Bartlett",
      "Johnson",
      "Zampa",
    ],
  ),
  named(
    {
      id: "ind",
      name: "India",
      code: "IND",
      players: squad("ind", [
        ["Abhishek Sharma", "batter"],
        ["Prabhsimran Singh", "batter"],
        ["Ishan Kishan", "keeper"],
        ["Shreyas Iyer", "batter"],
        ["Tilak Varma", "batter"],
        ["Shivam Dube", "allrounder"],
        ["Axar Patel", "allrounder"],
        ["Arshdeep Singh", "bowler"],
        ["Mohammed Siraj", "bowler"],
        ["Prince Yadav", "bowler"],
        ["Varun Chakaravarthy", "bowler"],
      ]),
    },
    [
      "Abhishek",
      "Prabhsimran",
      "Kishan",
      "Shreyas",
      "Tilak",
      "Dube",
      "Axar",
      "Arshdeep",
      "Siraj",
      "Prince",
      "Varun",
    ],
  ),
];

/**
 * The invented teams that played the demo match until 25 December 2026. They play no more, but stored balls
 * still name them.
 */
export const RETIRED_TEAMS: readonly [Team, Team] = [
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
