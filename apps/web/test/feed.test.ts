import { describe, expect, it } from "vitest";
import {
  BUCKETS,
  nextPredictableOver,
  scorePrediction,
  type ChatMessage,
  type LeaderboardEntry,
  type Prediction,
  type Waves,
} from "@krikbuzz/shared";
import { backoffDelay } from "../src/lib/backoff";
import { emptyFeed, lastSeqOf, reduceFeed, sumUpMissed, type Feed } from "../src/lib/feed";
import { decide, ranksOf } from "../src/lib/match";
import { script } from "./script";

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

  it("raises a few cards for each wave, and keeps the newest", () => {
    const crowd = (waves: Waves) => ({ type: "crowd" as const, matchId: "demo", watching: 5, waves });
    let feed = reduceFeed(emptyFeed, crowd({ "4": 2, OUT: 1 }));
    expect(feed.crowd!.watching).toBe(5);
    expect(feed.cards.map((card) => card.placard)).toEqual(["4", "4", "OUT"]);
    expect(reduceFeed(feed, crowd({})).cards).toBe(feed.cards);
    for (let round = 0; round < 5; round++) feed = reduceFeed(feed, crowd({ "6": 5_000 }));
    expect(feed.cards).toHaveLength(24);
    expect(new Set(feed.cards.map((card) => card.id)).size).toBe(24);
  });

  it("adds up what was missed while offline", () => {
    const missed = balls.slice(20, 50);
    expect(sumUpMissed([])).toBeNull();
    expect(sumUpMissed(missed)).toEqual({
      from: 21,
      to: 50,
      balls: 30,
      runs: states[50]!.state.innings[0]!.runs - states[20]!.state.innings[0]!.runs,
      wickets: states[50]!.state.innings[0]!.wickets - states[20]!.state.innings[0]!.wickets,
    });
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

  const waiting = (values: Partial<Prediction>): Prediction => ({
    id: "a",
    round: 1,
    innings: 1,
    over: 1,
    bucket: "6-10",
    status: "pending",
    points: null,
    actualRuns: null,
    createdAt: "",
    ...values,
  });
  /** The state right after the last ball of an over of the first innings. */
  const afterOver = (over: number) =>
    states.find(({ state }) => state.innings[0]!.overs.some((each) => each.over === over && each.complete))!;

  it("scores only the prediction whose over has ended", () => {
    const { overs } = afterOver(3).state.innings[0]!;
    const [first, second] = decide([waiting({ over: 3 }), waiting({ over: 4 })], afterOver(3));
    const runs = overs[2]!.runs;
    expect(first).toMatchObject({
      status: "settled",
      points: scorePrediction("6-10", runs),
      actualRuns: runs,
    });
    expect(second).toEqual(waiting({ over: 4 }));
    // Not before its last ball, and not in another round of the match.
    const oneBallEarlier = states[afterOver(3).lastSeq - 1]!;
    expect(decide([waiting({ over: 3 })], oneBallEarlier)).toEqual([waiting({ over: 3 })]);
    expect(decide([waiting({ over: 3, round: 2 })], afterOver(3))[0]!.status).toBe("pending");
  });

  it("keeps earlier results when later overs and the next match come", () => {
    const calls = [waiting({ over: 3 }), waiting({ over: 4 }), waiting({ innings: 2, over: 1 })];
    const decided = states.reduce(decide, calls);
    expect(decided.map((each) => each.status)).toEqual(["settled", "settled", "settled"]);
    expect(states.at(-1)!.round).toBeGreaterThan(1);
  });

  it("decides every over of a match as the server does, whatever a fan called", () => {
    const last = states.findLast(({ round, state }) => round === 1 && state.status === "complete")!;
    const calls = last.state.innings.flatMap((innings) =>
      Array.from({ length: 20 }, (_, index) => index + 1).flatMap((over) =>
        BUCKETS.map((bucket) => waiting({ innings: innings.number, over, bucket })),
      ),
    );
    // A phone that saw every ball, and one that was away until the end.
    const watched = states.filter(({ round }) => round === 1).reduce(decide, calls);
    expect(decide(calls, last)).toEqual(watched);
    for (const each of watched) {
      const { overs } = last.state.innings[each.innings - 1]!;
      const over = overs.find((one) => one.over === each.over);
      expect(each).toMatchObject(
        over
          ? { status: "settled", actualRuns: over.runs, points: scorePrediction(each.bucket, over.runs) }
          : { status: "void", points: null },
      );
    }
    expect(watched.some((each) => each.status === "void")).toBe(true);
  });

  it("knows how many places a fan has moved", () => {
    const board = (...ids: string[]) => ({
      type: "leaderboard" as const,
      matchId: "demo",
      leaderboard: ids.map((userId, index): LeaderboardEntry => {
        return { rank: index + 1, userId, name: userId, points: 0, correct: 0 };
      }),
    });
    let feed = reduceFeed(emptyFeed, board("a", "b", "c"));
    expect(ranksOf(feed, "c")).toEqual({ now: 3, before: null });
    feed = reduceFeed(feed, board("c", "a", "b", "d"));
    expect(ranksOf(feed, "c")).toEqual({ now: 1, before: 3 });
    expect(ranksOf(feed, "d")).toEqual({ now: 4, before: null });
    expect(ranksOf(feed, undefined)).toEqual({ now: null, before: null });
  });
});

it("backs off with jitter, up to a limit", () => {
  expect(backoffDelay(0, () => 1)).toBe(600);
  expect(backoffDelay(3, () => 1)).toBe(4_100);
  expect(backoffDelay(20, () => 1)).toBe(15_100);
  expect(backoffDelay(20, () => 0)).toBe(100);
});
