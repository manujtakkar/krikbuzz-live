import { describe, expect, it } from "vitest";
import {
  applyBall,
  ballLabel,
  createMatchState,
  currentInnings,
  formatBallNumber,
  nextDelivery,
  scriptForRound,
  type BallMessage,
  type ChatMessage,
  type StateMessage,
} from "@krikbuzz/shared";
import { backoffDelay } from "../src/lib/backoff";
import { emptyFeed, lastSeqOf, reduceFeed, type Feed } from "../src/lib/feed";
import { applyResult, nextPredictableOver } from "../src/lib/match";

/** Plays the script and returns every message a server would send, plus the state after each ball. */
function script(count: number): { balls: BallMessage[]; states: StateMessage[] } {
  let round = 1;
  let state = createMatchState(scriptForRound(1).battingFirstTeamId);
  const balls: BallMessage[] = [];
  const states: StateMessage[] = [{ type: "state", matchId: "demo", title: "", round, lastSeq: 0, state }];
  for (let seq = 1; seq <= count; seq++) {
    if (state.status === "complete") state = createMatchState(scriptForRound(++round).battingFirstTeamId);
    const delivery = nextDelivery(state, scriptForRound(round).seed);
    const battingTeamId = currentInnings(state).battingTeamId;
    state = applyBall(state, delivery);
    balls.push({
      ...delivery,
      type: "ball",
      matchId: "demo",
      seq,
      round,
      ts: 0,
      battingTeamId,
      ballNumber: formatBallNumber(delivery),
      runs: delivery.batRuns + delivery.extraRuns,
      label: ballLabel(delivery),
      batter: "",
      nonStriker: "",
      bowler: "",
      playerOut: null,
      fielder: null,
      score: { runs: 0, wickets: 0, legalBalls: 0, overs: "" },
      commentary: null,
      commentarySource: null,
      commentaryHi: null,
      commentaryHiSource: null,
    });
    states.push({ type: "state", matchId: "demo", title: "", round, lastSeq: seq, state });
  }
  return { balls, states };
}
const { balls, states } = script(300);
const seqs = (feed: Feed) => feed.balls.map((ball) => ball.seq);

describe("feed", () => {
  it("folds live balls into the same state as the server, across innings and rounds", () => {
    const feed = balls.reduce(reduceFeed, { ...emptyFeed, snapshot: states[0]! });
    expect(feed.snapshot).toEqual(states[300]);
    expect(feed.snapshot!.round).toBe(2);
  });

  it("keeps only the newest balls", () => {
    const feed = balls.reduce(reduceFeed, { ...emptyFeed, snapshot: states[0]! });
    expect(seqs(feed)).toHaveLength(120);
    expect(seqs(feed).at(-1)).toBe(300);
  });

  it("does not apply replayed balls twice after a reconnect", () => {
    let feed: Feed = { ...emptyFeed, snapshot: states[10]!, balls: balls.slice(0, 10) };
    feed = reduceFeed(feed, states[15]!); // The server sends its newest state first.
    for (const ball of balls.slice(10, 17)) feed = reduceFeed(feed, ball);
    expect(feed.snapshot).toEqual(states[17]);
    expect(seqs(feed)).toEqual(balls.slice(0, 17).map((ball) => ball.seq));
  });

  it("ignores a ball it already has", () => {
    const feed: Feed = { ...emptyFeed, snapshot: states[5]!, balls: balls.slice(0, 5) };
    expect(reduceFeed(feed, balls[4]!)).toBe(feed);
  });

  it("adds commentary to its ball and orders chat without repeats", () => {
    let feed: Feed = { ...emptyFeed, balls: balls.slice(0, 3) };
    feed = reduceFeed(feed, {
      type: "commentary",
      matchId: "demo",
      ballSeq: 2,
      text: "Lovely",
      source: "ai",
      textHi: "शानदार",
      sourceHi: "template",
    });
    expect(feed.balls.map((ball) => ball.commentary)).toEqual([null, "Lovely", null]);
    expect(feed.balls[1]).toMatchObject({ commentaryHi: "शानदार", commentaryHiSource: "template" });
    const chat = (id: number): ChatMessage => ({
      type: "chat",
      id,
      matchId: "demo",
      userId: "u",
      name: "n",
      text: "t",
      createdAt: "",
    });
    for (const id of [2, 1, 2]) feed = reduceFeed(feed, chat(id));
    expect(feed.chat.map((message) => message.id)).toEqual([1, 2]);
  });

  it("knows which seq to resume from", () => {
    expect(lastSeqOf(emptyFeed)).toBe(0);
    expect(lastSeqOf({ ...emptyFeed, snapshot: states[9]! })).toBe(9);
    expect(lastSeqOf({ ...emptyFeed, snapshot: states[9]!, balls: balls.slice(0, 7) })).toBe(7);
  });
});

describe("predictions", () => {
  it("offers the next over, then the next innings, then nothing", () => {
    expect(nextPredictableOver(states[0]!.state)).toEqual({ innings: 1, over: 1 });
    expect(nextPredictableOver(states[1]!.state)).toEqual({ innings: 1, over: 2 });
    const lastOver = states.find(({ state }) => state.innings[0]!.overs.at(-1)?.over === 20)!;
    expect(nextPredictableOver(lastOver.state)).toEqual({ innings: 2, over: 1 });
    const finished = states.find(({ state }) => state.status === "complete")!;
    expect(nextPredictableOver(finished.state)).toBeNull();
  });

  it("scores only the matching prediction", () => {
    const base = {
      id: "a",
      round: 1,
      innings: 1 as const,
      bucket: "6-10" as const,
      status: "pending" as const,
      points: null,
      actualRuns: null,
      createdAt: "",
    };
    const [first, second] = applyResult(
      [
        { ...base, over: 3 },
        { ...base, over: 4 },
      ],
      { type: "prediction_result", matchId: "demo", round: 1, innings: 1, over: 3, runs: 12, bucket: "11+" },
    );
    expect(first).toMatchObject({ status: "settled", points: 3, actualRuns: 12 });
    expect(second).toMatchObject({ status: "pending" });
  });
});

it("backs off with jitter, up to a limit", () => {
  expect(backoffDelay(0, () => 1)).toBe(600);
  expect(backoffDelay(3, () => 1)).toBe(4_100);
  expect(backoffDelay(20, () => 1)).toBe(15_100);
  expect(backoffDelay(20, () => 0)).toBe(100);
});
