/**
 * Real cricket around our own matches. Live scores, fixtures and series come from CricketData. Statistics,
 * rankings and old scorecards are counted from the files of Cricsheet.
 */

/** One real match somewhere in the world, as the data provider reports it. */
export interface WorldMatch {
  id: string;
  league: string;
  title: string;
  status: string;
  venue: string;
  stage: "upcoming" | "live" | "finished";
  /** "T20", "ODI", "Test", or empty when the provider does not say. */
  format: string;
  /** Epoch milliseconds, or null when the provider does not say. */
  startsAt: number | null;
  seriesId: string | null;
  isInternational: boolean;
  isWomen: boolean;
  /** The side that batted first comes first, as soon as somebody has batted. */
  teams: { name: string; code: string; score: string | null }[];
}

export interface WorldScores {
  /** False when the server has no key for the data provider. */
  isConnected: boolean;
  updatedAt: number | null;
  matches: WorldMatch[];
}

export interface BattingLine {
  /** Null when no page exists for this player. */
  playerId: string | null;
  name: string;
  how: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}
export interface BowlingLine {
  playerId: string | null;
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
}
export interface InningsCard {
  title: string;
  /** "171/6 (20)" */
  score: string;
  extras: number | null;
  batting: BattingLine[];
  bowling: BowlingLine[];
}

/** A video on YouTube that an admin chose for a match: the stream of a board or a broadcaster. */
export interface MatchVideo {
  youtubeId: string;
  title: string;
  channel: string;
}

export interface WorldMatchPage {
  match: WorldMatch;
  video: MatchVideo | null;
  toss: string | null;
  innings: InningsCard[];
  /** Why there is no scorecard. Null when there is one. */
  missing: "not-started" | "not-offered" | "try-later" | null;
  updatedAt: number | null;
}

export interface SeriesPage {
  id: string;
  name: string;
  matches: WorldMatch[];
  table: { team: string; played: number; won: number; lost: number; tied: number; noResult: number }[];
  updatedAt: number;
}

/** A group of matches that are counted together, such as men's T20 internationals. */
export interface Competition {
  id: string;
  name: string;
  matches: number;
  from: string;
  to: string;
}
export interface StatsOverview {
  /** False until the first files are read. */
  isReady: boolean;
  updatedAt: number | null;
  competitions: Competition[];
}

export interface RankedTeam {
  teamId: string;
  name: string;
  rating: number;
  matches: number;
  form: string[];
}
export interface RankedPlayer {
  playerId: string;
  name: string;
  team: string;
  rating: number;
  matches: number;
}
export interface Rankings {
  competition: Competition;
  teams: RankedTeam[];
  batters: RankedPlayer[];
  bowlers: RankedPlayer[];
  allRounders: RankedPlayer[];
}

export interface Leader {
  playerId: string;
  name: string;
  team: string;
  value: number;
}
export interface CompetitionPage {
  competition: Competition;
  seasons: string[];
  /** The season of these numbers. Null means all of them. */
  season: string | null;
  runs: Leader[];
  wickets: Leader[];
  sixes: Leader[];
  results: GameSummary[];
}

export interface GameSummary {
  id: string;
  competitionId: string;
  date: string;
  event: string;
  venue: string;
  result: string;
  teams: { teamId: string; name: string; score: string | null; isWinner: boolean }[];
}
export interface GamePage {
  game: GameSummary;
  innings: InningsCard[];
}

export interface PlayerRecord {
  competition: string;
  matches: number;
  batting: {
    innings: number;
    runs: number;
    balls: number;
    outs: number;
    highest: number;
    isHighestNotOut: boolean;
    fifties: number;
    hundreds: number;
    fours: number;
    sixes: number;
  };
  bowling: {
    innings: number;
    balls: number;
    runs: number;
    wickets: number;
    best: string | null;
    fourWickets: number;
  };
}
export interface PlayerPage {
  id: string;
  name: string;
  team: string;
  teamId: string;
  records: PlayerRecord[];
  /** Newest first. */
  recent: {
    gameId: string;
    date: string;
    competition: string;
    against: string;
    batting: { runs: number; balls: number; isOut: boolean } | null;
    bowling: { overs: string; runs: number; wickets: number } | null;
  }[];
}

export interface TeamPage {
  id: string;
  name: string;
  competitions: { name: string; played: number; won: number; lost: number; other: number }[];
  /** Newest first. */
  results: GameSummary[];
  batters: Leader[];
  bowlers: Leader[];
  opponents: { teamId: string; name: string; played: number; won: number; lost: number }[];
}

export interface SearchResults {
  players: { id: string; name: string; team: string }[];
  teams: { id: string; name: string }[];
}

/** "18.3" for 111 legal balls. */
export const oversOf = (balls: number): string =>
  `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ""}`;

export const battingAverage = ({ runs, outs }: { runs: number; outs: number }) =>
  outs > 0 ? (runs / outs).toFixed(1) : null;
export const economyRate = ({ runs, balls }: { runs: number; balls: number }) =>
  balls > 0 ? ((runs / balls) * 6).toFixed(2) : null;
