import { formatOvers } from "./engine";
import type { Bucket, CommentarySource, Delivery, InningsNumber, MatchState } from "./types";

/** One ball as sent over REST and the WebSocket. It extends Delivery, so clients can fold it directly. */
export interface BallMessage extends Delivery {
  type: "ball";
  matchId: string;
  /** Contiguous per match. Never resets. */
  seq: number;
  /** Playthrough number. The demo loops, so each new match is a new round. */
  round: number;
  /** Epoch milliseconds when the ball was written. */
  ts: number;
  battingTeamId: string;
  /** The usual cricket name for the ball, such as "12.3". */
  ballNumber: string;
  /** All runs from this ball. */
  runs: number;
  /** Short text for the over strip: ".", "4", "W", "1wd". */
  label: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  playerOut: string | null;
  fielder: string | null;
  /** Innings score after this ball. */
  score: { runs: number; wickets: number; legalBalls: number; overs: string };
  commentary: string | null;
  commentarySource: CommentarySource | null;
  /** The same ball in Hindi. */
  commentaryHi: string | null;
  commentaryHiSource: CommentarySource | null;
}

export interface StateMessage {
  type: "state";
  matchId: string;
  title: string;
  round: number;
  /** The snapshot includes every ball up to and including this seq. */
  lastSeq: number;
  state: MatchState;
}

/** The score of one match, short enough for a list of all matches. */
export interface MatchScore {
  id: string;
  score: { innings: InningsNumber; teamId: string; runs: number; wickets: number; overs: string }[];
  target: number | null;
  result: string | null;
}

export const scoreOf = (id: string, state: MatchState): MatchScore => ({
  id,
  score: state.innings.map((innings) => ({
    innings: innings.number,
    teamId: innings.battingTeamId,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
  })),
  target: state.target,
  result: state.result?.text ?? null,
});

/** Every fan gets the scores of all matches, whichever match they watch. */
export interface ScoresMessage {
  type: "scores";
  matches: MatchScore[];
}

export interface CommentaryMessage {
  type: "commentary";
  matchId: string;
  ballSeq: number;
  text: string;
  source: CommentarySource;
  /** The same ball in Hindi. */
  textHi: string;
  sourceHi: CommentarySource;
}

/** The ball with the lines from a commentary message filled in. */
export function withCommentary(ball: BallMessage, message: CommentaryMessage): BallMessage {
  return {
    ...ball,
    commentary: message.text,
    commentarySource: message.source,
    commentaryHi: message.textHi,
    commentaryHiSource: message.sourceHi,
  };
}

export interface ChatMessage {
  type: "chat";
  id: number;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

/** Moderation decided too late to stop this message, so clients take it down. */
export interface ChatRemovedMessage {
  type: "chat_removed";
  matchId: string;
  id: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correct: number;
}

export interface LeaderboardMessage {
  type: "leaderboard";
  matchId: string;
  leaderboard: LeaderboardEntry[];
}

/** Sent once per settled over. Each client scores its own prediction with `scorePrediction`. */
export interface PredictionResultMessage {
  type: "prediction_result";
  matchId: string;
  round: number;
  innings: InningsNumber;
  over: number;
  runs: number;
  bucket: Bucket;
}

export interface InningsSummaryMessage {
  type: "innings_summary";
  matchId: string;
  round: number;
  innings: InningsNumber;
  summary: string;
  highlights: string[];
  source: CommentarySource;
}

/** What fans can wave from the stands, like the cards that a cricket crowd holds up. */
export const PLACARDS = ["4", "6", "OUT", "👏", "🥁"] as const;
export type Placard = (typeof PLACARDS)[number];
export type Waves = Partial<Record<Placard, number>>;

/** What a client may send over the WebSocket, besides a reaction. */
export interface WaveMessage {
  type: "wave";
  placard: Placard;
}

/** The size of the crowd, and the placards waved since the last such message. */
export interface CrowdMessage {
  type: "crowd";
  matchId: string;
  watching: number;
  waves: Waves;
}

/** What a fan can feel about a ball, one tap each. No account is needed, and nothing is stored. */
export const REACTIONS = ["fire", "shocked", "clap", "heartbreak"] as const;
export type Reaction = (typeof REACTIONS)[number];
export type ReactionCounts = Partial<Record<Reaction, number>>;
/** The server ignores what one connection sends beyond this. */
export const REACTIONS_PER_SECOND = 5;

export interface ReactionMessage {
  type: "reaction";
  reaction: Reaction;
}

/** What fans on all servers sent since the last such message. At most one a second, without a `seq`. */
export interface ReactionsMessage {
  type: "reactions";
  matchId: string;
  counts: ReactionCounts;
}

/** Sent just before the server closes a socket that it cannot serve. */
export interface ErrorMessage {
  type: "error";
  code: "invalid_since" | "match_not_found" | "unavailable";
  message: string;
}

export type BroadcastMessage =
  | BallMessage
  | CommentaryMessage
  | ChatMessage
  | ChatRemovedMessage
  | LeaderboardMessage
  | PredictionResultMessage
  | InningsSummaryMessage
  | CrowdMessage;
export type ServerMessage = BroadcastMessage | StateMessage | ScoresMessage | ReactionsMessage | ErrorMessage;

/** Live numbers that anyone can ask for: `GET /api/status`. */
export interface StatusReport {
  /** The server that answered. */
  instance: string;
  /** Its clock, so a client can compare times. */
  now: number;
  uptimeSeconds: number;
  memoryMb: number;
  lastBall: { seq: number; agoMs: number };
  /** Connections on this server, and fans over all servers. */
  sockets: number;
  watching: number;
  /** How long the newest balls took from the start of their database write until every socket had them. */
  delivery: { balls: number; medianMs: number | null; p95Ms: number | null; maxMs: number | null };
  ai: {
    requestsToday: number;
    dailyLimit: number;
    /** Kept for moderation and Ask, so commentary cannot use them up. */
    reservedForFans: number;
    accepted: number;
    refused: number;
    /** The newest lines that a real model wrote and the check refused. */
    latest: RefusedLine[];
  };
}

export interface RefusedLine {
  id: number;
  purpose: string;
  text: string;
  problem: string;
  about: string;
}

/** The verdict on one line about one ball: `POST /api/matches/:id/balls/:seq/check`. */
export interface LineVerdict {
  ok: boolean;
  /** Why it was refused. */
  problem: string | null;
  language: "en" | "hi";
}

export interface Prediction {
  id: string;
  round: number;
  innings: InningsNumber;
  over: number;
  bucket: Bucket;
  status: "pending" | "settled" | "void";
  points: number | null;
  actualRuns: number | null;
  createdAt: string;
}

/** Friends who predict against each other: `GET /api/rooms/:code`. */
export interface Room {
  code: string;
  matchId: string;
  /** Everybody in the room, those without points last. Only predictions made in the room count. */
  ranking: LeaderboardEntry[];
  /** Who has predicted the next over. What they said stays hidden. Null when there is no next over. */
  next: { innings: InningsNumber; over: number; called: string[] } | null;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
}
