export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 20;
export const MAX_OVERS_PER_BOWLER = 4;
export const MAX_WICKETS = 10;

export type InningsNumber = 1 | 2;
export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketKind = "bowled" | "caught" | "lbw" | "stumped" | "runout";

export interface Wicket {
  kind: WicketKind;
  playerOutId: string;
  /** Catcher, keeper or thrower. Absent for bowled and lbw. */
  fielderId?: string;
}

/** The eight directions around a right-handed batter, clockwise from behind the wicket. */
export const ZONES = [
  "fine leg",
  "square leg",
  "midwicket",
  "long on",
  "long off",
  "cover",
  "point",
  "third man",
] as const;
export type Zone = (typeof ZONES)[number];
export type Stroke =
  "drive" | "cut" | "pull" | "flick" | "sweep" | "glance" | "loft" | "edge" | "block" | "miss";

/** What the batter did with the ball. The engine ignores it, because it does not change the score. */
export interface Shot {
  stroke: Stroke;
  /** Where the ball went. Null after a block, a miss or an edge behind. */
  zone: Zone | null;
}

/** Which side of the screen a six flies to. */
export const DIRECTIONS = [
  "straight",
  "long-off",
  "cover",
  "point",
  "third man",
  "fine leg",
  "square leg",
  "long-on",
] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** What happened on one ball. This is the only input to the engine. */
export interface Delivery {
  innings: InningsNumber;
  /** 1-based over number. */
  over: number;
  /**
   * 1-based number of the legal ball being attempted. A wide or no-ball does not use it up,
   * so the next delivery carries the same number, as on a TV scorecard.
   */
  ballInOver: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  /** Runs credited to the batter. */
  batRuns: number;
  /** Set when the ball reached the rope off the bat. */
  boundary: 4 | 6 | null;
  extraType: ExtraType | null;
  /** All extras on this ball, including the one-run penalty for a wide or no-ball. */
  extraRuns: number;
  /** True when this delivery is itself a free hit. */
  freeHit: boolean;
  wicket: Wicket | null;
  /** Null for a wide, and for balls stored before shots were recorded. */
  shot: Shot | null;
  /** Only for a six. Absent when nobody recorded it, as in the real matches. Then it counts as straight. */
  direction?: Direction;
}

export interface BatterCard {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  status: "yet_to_bat" | "batting" | "out";
  dismissal: { kind: WicketKind; bowlerId: string; fielderId?: string } | null;
}

export interface BowlerCard {
  playerId: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
}

export interface OverSummary {
  over: number;
  bowlerId: string;
  /** Every run in the over, including all extras. Predictions settle on this number. */
  runs: number;
  /** Runs charged to the bowler, used for maidens. */
  bowlerRuns: number;
  wickets: number;
  legalBalls: number;
  /** Short labels such as "4", "W", "1wd", in the order bowled. */
  balls: string[];
  complete: boolean;
}

export interface InningsState {
  number: InningsNumber;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  /** All deliveries, legal or not. */
  deliveries: number;
  extras: { wides: number; noBalls: number; byes: number; legByes: number };
  batters: BatterCard[];
  bowlers: BowlerCard[];
  strikerId: string;
  nonStrikerId: string;
  overs: OverSummary[];
  /** True when the next delivery is a free hit. */
  freeHitNext: boolean;
  fallOfWickets: { wicket: number; runs: number; legalBalls: number; playerId: string }[];
  complete: boolean;
}

export interface MatchState {
  /** One entry until the chase begins, then two. */
  innings: InningsState[];
  currentInnings: InningsNumber;
  target: number | null;
  status: "live" | "complete";
  result: { winnerTeamId: string | null; text: string } | null;
}

export type CommentarySource = "ai" | "template";
export const BUCKETS = ["0-5", "6-10", "11+"] as const;
export type Bucket = (typeof BUCKETS)[number];
