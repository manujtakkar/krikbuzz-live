import type { MatchInfo, MatchRecord } from "./matches";
import type { Team } from "./teams";

/**
 * Three real matches that the app plays again, ball by ball. The balls are on the server, in
 * `apps/server/src/data`. They come from Cricsheet, under the Open Data Commons Attribution License.
 */

type Names = [name: string, shortName: string, role?: "keeper"][];

/** The players in the order in which they batted. Those who did not bat come last. */
const team = (id: string, name: string, code: string, players: Names): Team => ({
  id,
  name,
  code,
  players: players.map(([fullName, shortName, role], index) => ({
    id: `${id}-${index + 1}`,
    name: fullName,
    shortName,
    ...(role && { role }),
  })),
});

/** India comes second, because the second team of a match is drawn in blue. */
const realMatch = (id: string, [rival, india]: [Team, Team], record: MatchRecord): MatchInfo => ({
  id,
  title: `${india.name} v ${rival.name}`,
  teams: [rival, india],
  record,
});

export const REAL_MATCHES: MatchInfo[] = [
  realMatch(
    "ind-sa-2024",
    [
      team("rsa24", "South Africa", "SA", [
        ["Reeza Hendricks", "Hendricks"],
        ["Quinton de Kock", "de Kock", "keeper"],
        ["Aiden Markram", "Markram"],
        ["Tristan Stubbs", "Stubbs"],
        ["Heinrich Klaasen", "Klaasen"],
        ["David Miller", "Miller"],
        ["Marco Jansen", "Jansen"],
        ["Keshav Maharaj", "Maharaj"],
        ["Kagiso Rabada", "Rabada"],
        ["Anrich Nortje", "Nortje"],
        ["Tabraiz Shamsi", "Shamsi"],
      ]),
      team("ind24", "India", "IND", [
        ["Rohit Sharma", "Rohit"],
        ["Virat Kohli", "Kohli"],
        ["Rishabh Pant", "Pant", "keeper"],
        ["Suryakumar Yadav", "Suryakumar"],
        ["Axar Patel", "Axar"],
        ["Shivam Dube", "Dube"],
        ["Hardik Pandya", "Hardik"],
        ["Ravindra Jadeja", "Jadeja"],
        ["Kuldeep Yadav", "Kuldeep"],
        ["Arshdeep Singh", "Arshdeep"],
        ["Jasprit Bumrah", "Bumrah"],
      ]),
    ],
    { event: "T20 World Cup final", date: "2024-06-29", place: "Bridgetown" },
  ),
  realMatch(
    "ind-pak-2022",
    [
      team("pak22", "Pakistan", "PAK", [
        ["Mohammad Rizwan", "Rizwan", "keeper"],
        ["Babar Azam", "Babar"],
        ["Shan Masood", "Masood"],
        ["Iftikhar Ahmed", "Iftikhar"],
        ["Shadab Khan", "Shadab"],
        ["Haider Ali", "Haider"],
        ["Mohammad Nawaz", "Nawaz"],
        ["Asif Ali", "Asif"],
        ["Shaheen Shah Afridi", "Shaheen"],
        ["Haris Rauf", "Rauf"],
        ["Naseem Shah", "Naseem"],
      ]),
      team("ind22", "India", "IND", [
        ["KL Rahul", "Rahul"],
        ["Rohit Sharma", "Rohit"],
        ["Virat Kohli", "Kohli"],
        ["Suryakumar Yadav", "Suryakumar"],
        ["Axar Patel", "Axar"],
        ["Hardik Pandya", "Hardik"],
        ["Dinesh Karthik", "Karthik", "keeper"],
        ["Ravichandran Ashwin", "Ashwin"],
        ["Mohammed Shami", "Shami"],
        ["Bhuvneshwar Kumar", "Bhuvneshwar"],
        ["Arshdeep Singh", "Arshdeep"],
      ]),
    ],
    { event: "T20 World Cup", date: "2022-10-23", place: "Melbourne" },
  ),
  realMatch(
    "ind-nz-2026",
    [
      team("nzl26", "New Zealand", "NZ", [
        ["Tim Seifert", "Seifert", "keeper"],
        ["Finn Allen", "Allen"],
        ["Rachin Ravindra", "Ravindra"],
        ["Glenn Phillips", "Phillips"],
        ["Mark Chapman", "Chapman"],
        ["Daryl Mitchell", "Mitchell"],
        ["Mitchell Santner", "Santner"],
        ["James Neesham", "Neesham"],
        ["Matt Henry", "Henry"],
        ["Lockie Ferguson", "Ferguson"],
        ["Jacob Duffy", "Duffy"],
      ]),
      team("ind26", "India", "IND", [
        ["Sanju Samson", "Samson"],
        ["Abhishek Sharma", "Abhishek"],
        ["Ishan Kishan", "Kishan"],
        ["Hardik Pandya", "Hardik"],
        ["Suryakumar Yadav", "Suryakumar"],
        ["Tilak Varma", "Tilak"],
        ["Shivam Dube", "Dube"],
        ["Axar Patel", "Axar"],
        ["Arshdeep Singh", "Arshdeep"],
        ["Varun Chakaravarthy", "Varun"],
        ["Jasprit Bumrah", "Bumrah"],
      ]),
    ],
    { event: "T20 World Cup final", date: "2026-03-08", place: "Ahmedabad" },
  ),
];
