import { describe, expect, it } from "vitest";
import type { BallMessage } from "@krikbuzz/shared";
import { callOf, pickNextBall } from "../src/lib/headline";
import { findHindiVoice, lineOf, radioLanguage } from "../src/lib/language";
import { script } from "./script";

const plain = script(20).balls.find((ball) => ball.boundary === null && ball.wicket === null)!;
const ball = (seq: number, changes: Partial<BallMessage> = {}): BallMessage => ({
  ...plain,
  seq,
  commentary: `Line ${seq}`,
  commentarySource: "template",
  ...changes,
});

describe("the language of a line", () => {
  it("follows the fan's choice, and falls back to English for balls without Hindi", () => {
    const both = ball(1, { commentaryHi: "चार रन!", commentaryHiSource: "ai" });
    expect(lineOf(both, "hi")).toEqual({ text: "चार रन!", source: "ai", language: "hi" });
    expect(lineOf(both, "en")).toEqual({ text: "Line 1", source: "template", language: "en" });
    expect(lineOf(ball(2), "hi")).toMatchObject({ text: "Line 2", language: "en" });
    expect(lineOf(ball(3, { commentary: null }), "en")).toBeNull();
  });
});

describe("the voice of the radio", () => {
  const rishi = { lang: "en-IN", localService: true };
  const fromNetwork = { lang: "hi-IN", localService: false };
  /** Some Android phones write the language with an underscore. */
  const onDevice = { lang: "hi_IN", localService: true };

  it("prefers a Hindi voice on the device, and takes one from the network when there is no other", () => {
    expect(findHindiVoice([rishi, fromNetwork, onDevice])).toBe(onDevice);
    expect(findHindiVoice([rishi, fromNetwork])).toBe(fromNetwork);
    expect(findHindiVoice([rishi])).toBeNull();
  });

  it("speaks English instead of Hindi only when the browser has listed its voices and none fits", () => {
    expect(radioLanguage("hi", [])).toBe("hi");
    expect(radioLanguage("hi", [rishi, fromNetwork])).toBe("hi");
    expect(radioLanguage("hi", [rishi])).toBe("en");
    expect(radioLanguage("en", [onDevice])).toBe("en");
  });
});

describe("match radio", () => {
  const wicket = { wicket: { kind: "bowled" as const, playerOutId: plain.strikerId } };
  const next = (balls: BallMessage[], after: number) => pickNextBall(balls, after)?.seq ?? null;

  it("reads out the newest ball when nothing special happened", () => {
    expect(next([ball(1), ball(2), ball(3)], 1)).toBe(3);
  });

  it("puts a wicket before a six, and a six before a four", () => {
    const over = [ball(1, { boundary: 6 }), ball(2, wicket), ball(3, { boundary: 4 }), ball(4)];
    expect(next(over, 0)).toBe(2);
    expect(next([over[0]!, over[2]!, over[3]!], 0)).toBe(1);
  });

  it("never repeats a ball, waits for the line, and forgets old news", () => {
    expect(next([ball(1), ball(2)], 2)).toBeNull();
    expect(next([ball(1), ball(2, { commentary: null })], 1)).toBeNull();
    const longAgo = [ball(1, wicket), ...[2, 3, 4, 5, 6, 7].map((seq) => ball(seq))];
    expect(next(longAgo, 0)).toBe(7);
  });
});

describe("what the radio says", () => {
  const line = (text: string, language: "en" | "hi" = "en") => ({ text, source: "ai" as const, language });
  const score = { runs: 46, wickets: 1, legalBalls: 48, overs: "8.0" };
  const long =
    "FOUR! Zaveri pulls Bhotkar through midwicket. Nobody moved. The crowd is on its feet and singing.";
  const small = (changes: Partial<BallMessage>) =>
    ball(1, { ballInOver: 2, batter: "Kabir Zaveri", extraType: null, runs: 0, score, ...changes });

  it("reads the whole line of a replay, which leaves time for it", () => {
    expect(callOf(small({}), line(long), false)).toBe(long);
  });

  it("keeps small balls short when balls come fast, and gives the score after an over", () => {
    const call = (changes: Partial<BallMessage>, language: "en" | "hi" = "en") =>
      callOf(small(changes), line("A long line about it.", language), true);
    expect(call({})).toBe("No run.");
    expect(call({ runs: 1 })).toBe("Single to Zaveri.");
    expect(call({ runs: 2 })).toBe("2 to Zaveri.");
    expect(call({ runs: 1, extraType: "wide" })).toBe("Wide.");
    expect(call({ runs: 1, ballInOver: 6 })).toBe("End of the over. 46 for 1.");
    expect(call({ runs: 1, ballInOver: 6, extraType: "wide" })).toBe("Wide.");
    expect(call({ runs: 1 }, "hi")).toBe("1 रन।");
    expect(call({ ballInOver: 6 }, "hi")).toBe("ओवर पूरा। 46 पर 1।");
  });

  it("tells a big moment in whole sentences, but not for ever", () => {
    expect(callOf(small({ boundary: 4 }), line(long), true)).toBe(
      "FOUR! Zaveri pulls Bhotkar through midwicket. Nobody moved.",
    );
    expect(callOf(small({ boundary: 4 }), line("Four without a stop"), true)).toBe("Four without a stop");
  });
});
