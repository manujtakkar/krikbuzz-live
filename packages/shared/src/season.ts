/** What one player did over the last finished matches. Counted from the stored balls, never written by AI. */
export interface PlayerSeason {
  playerId: string;
  teamId: string;
  batting: {
    innings: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    outs: number;
    highest: number;
  };
  bowling: { innings: number; legalBalls: number; runs: number; wickets: number; mostWickets: number };
}

export interface TeamSeason {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  /** Runs per over scored, less runs per over given away. */
  netRunRate: number;
  /** Oldest first: "W", "L" or "T" for up to the last five. */
  form: string[];
}

export interface Season {
  /** How many finished matches these numbers cover. 0 for a replay of one real match. */
  matches: number;
  players: PlayerSeason[];
  /** Best first. */
  table: TeamSeason[];
}
