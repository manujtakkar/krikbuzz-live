import {
  applyBall,
  createMatchState,
  withCommentary,
  type BallMessage,
  type ChatMessage,
  type CrowdMessage,
  type InningsSummaryMessage,
  type LeaderboardEntry,
  type MatchScore,
  type Placard,
  type PredictionResultMessage,
  type ServerMessage,
  type StateMessage,
} from "@krikbuzz/shared";

/** Long lists are capped, so a phone left open all evening stays fast. */
const MAX_BALLS = 120;
const MAX_CHAT = 200;
const MAX_CARDS = 24;

/** A card that a fan somewhere has just held up. */
export interface RaisedCard {
  id: number;
  placard: Placard;
}

export interface Feed {
  snapshot: StateMessage | null;
  /** Oldest first, contiguous. */
  balls: BallMessage[];
  chat: ChatMessage[];
  /** Null until loaded. */
  leaderboard: LeaderboardEntry[] | null;
  /** The one before the last over, which shows who has moved. */
  oldLeaderboard: LeaderboardEntry[] | null;
  /** Newest first. */
  summaries: InningsSummaryMessage[];
  lastResult: PredictionResultMessage | null;
  crowd: CrowdMessage | null;
  /** Oldest first. */
  cards: RaisedCard[];
  /** The scores of all matches, for the list at the top. */
  scores: MatchScore[];
}

export const emptyFeed: Feed = {
  snapshot: null,
  balls: [],
  chat: [],
  leaderboard: null,
  oldLeaderboard: null,
  summaries: [],
  lastResult: null,
  crowd: null,
  cards: [],
  scores: [],
};

/** What happened while the connection was down. */
export interface Missed {
  /** The seqs of the first and last ball that were missed. */
  from: number;
  to: number;
  balls: number;
  runs: number;
  wickets: number;
}

/** Adds up the balls that were replayed after a lost connection, or null when there were none. */
export function sumUpMissed(balls: BallMessage[]): Missed | null {
  if (balls.length === 0) return null;
  return {
    from: balls[0]!.seq,
    to: balls.at(-1)!.seq,
    balls: balls.length,
    runs: balls.reduce((sum, ball) => sum + ball.runs, 0),
    wickets: balls.filter((ball) => ball.wicket !== null).length,
  };
}

/** The last ball this client has. Sent as `since` when reconnecting. */
export function lastSeqOf(feed: Feed): number {
  return feed.balls.at(-1)?.seq ?? feed.snapshot?.lastSeq ?? 0;
}

/** Applies one server message. Pure, so every rule here is easy to test. */
export function reduceFeed(feed: Feed, message: ServerMessage): Feed {
  switch (message.type) {
    case "state":
      return { ...feed, snapshot: message };
    case "ball":
      return addBall(feed, message);
    case "commentary":
      return {
        ...feed,
        balls: feed.balls.map((ball) =>
          ball.seq === message.ballSeq ? withCommentary(ball, message) : ball,
        ),
      };
    case "chat":
      return { ...feed, chat: mergeChat(feed.chat, [message]) };
    case "chat_removed":
      return { ...feed, chat: feed.chat.filter((each) => each.id !== message.id) };
    case "leaderboard":
      return { ...feed, leaderboard: message.leaderboard, oldLeaderboard: feed.leaderboard };
    case "prediction_result":
      return { ...feed, lastResult: message };
    case "innings_summary":
      return { ...feed, summaries: mergeSummaries(feed.summaries, [message]) };
    case "crowd":
      return { ...feed, crowd: message, cards: raiseCards(feed.cards, message.waves) };
    case "scores":
      return { ...feed, scores: message.matches };
    default:
      // Reactions are only for the effects. A newer server may also send something this page does not know.
      return feed;
  }
}

/**
 * Adds a ball to the list, and folds it into the score with the same `applyBall` the server uses.
 * After a reconnect the snapshot is already ahead of the replayed balls, so those only join the list.
 */
function addBall(feed: Feed, ball: BallMessage): Feed {
  if (ball.seq <= (feed.balls.at(-1)?.seq ?? 0)) return feed;
  const balls = [...feed.balls, ball].slice(-MAX_BALLS);
  const { snapshot } = feed;
  if (!snapshot || ball.seq !== snapshot.lastSeq + 1) return { ...feed, balls };
  const before = ball.round > snapshot.round ? createMatchState(ball.battingTeamId) : snapshot.state;
  return {
    ...feed,
    balls,
    snapshot: { ...snapshot, round: ball.round, lastSeq: ball.seq, state: applyBall(before, ball) },
  };
}

/** A wild crowd is shown by a few cards of each kind, so the picture stays readable. */
function raiseCards(cards: RaisedCard[], waves: CrowdMessage["waves"]): RaisedCard[] {
  let id = cards.at(-1)?.id ?? 0;
  const raised = Object.entries(waves).flatMap(([placard, count]) =>
    Array.from({ length: Math.min(count, 8) }, () => ({ id: ++id, placard: placard as Placard })),
  );
  return raised.length === 0 ? cards : [...cards, ...raised].slice(-MAX_CARDS);
}

/** Joins history from REST with live messages, without repeats, oldest first. */
export function mergeChat(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map([...current, ...incoming].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_CHAT);
}

export function mergeSummaries(
  current: InningsSummaryMessage[],
  incoming: InningsSummaryMessage[],
): InningsSummaryMessage[] {
  const byInnings = new Map([...current, ...incoming].map((each) => [each.round * 2 + each.innings, each]));
  return [...byInnings.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, each]) => each)
    .slice(0, 4);
}
