import { describe, expect, it } from "vitest";
import { bowlingPlanOf } from "@krikbuzz/shared";
import { storyAt } from "../src/lib/currentMatch";
import { qrCode } from "../src/lib/qr";
import { roomAt } from "../src/lib/room";
import { changeBall, openFilm, outcomeOf, playOn, shorten } from "../src/story/film";
import { script } from "./script";

const { balls } = script(400);
const film = {
  matchId: "demo",
  battingFirstTeamId: "aus",
  balls: balls.filter((ball) => ball.round === 1),
};

describe("addresses", () => {
  it("finds the story pages and their match", () => {
    expect(storyAt("/what-if")).toMatchObject({ page: "what-if", match: { id: "ind-sa-2024" } });
    expect(storyAt("/highlights/demo/")).toMatchObject({ page: "highlights", match: { id: "demo" } });
    for (const path of ["/", "/what-if/none", "/what-if/demo/x", "/m/ind-sa-2024"]) {
      expect(storyAt(path)).toBeNull();
    }
  });

  it("finds rooms", () => {
    expect(roomAt("/room")).toEqual({ code: null, isScreen: false });
    expect(roomAt("/room/k7qxm")).toEqual({ code: "K7QXM", isScreen: false });
    expect(roomAt("/room/K7QXM/screen")).toEqual({ code: "K7QXM", isScreen: true });
    for (const path of ["/rooms", "/room/a-b", "/room/K7QXM/other", "/room/K7QXM/screen/x"]) {
      expect(roomAt(path)).toBeNull();
    }
  });
});

describe("a changed match", () => {
  const scenes = openFilm(film);
  const plan = bowlingPlanOf(film.balls);

  it("keeps the moment, changes the result, and goes on to an end", () => {
    const scene = scenes[150]!;
    const changed = changeBall(scene, "6", plan);
    expect(changed.before).toBe(scene.before);
    expect(changed.ball).toMatchObject({
      runs: 6,
      ballNumber: scene.ball.ballNumber,
      batter: expect.any(String),
    });
    expect(changed.ball.seq).toBeGreaterThan(1_000_000);
    const ending = playOn(changed, 1, plan);
    expect(ending.at(-1)!.after.status).toBe("complete");
    const short = shorten(ending, 14);
    expect(short).toHaveLength(14);
    expect(short.slice(-6)).toEqual(ending.slice(-6));
  });

  it("knows what a ball was", () => {
    const named = Object.fromEntries(film.balls.map((ball) => [ball.label, outcomeOf(ball)]));
    expect(named).toMatchObject({ ".": "0", "4": "4", "6": "6", W: "wicket", "1wd": "wide" });
  });
});

describe("the QR code", () => {
  // A picture of it was read with a camera library when this was written. This keeps it the same.
  it("has the size and the three corners that a camera looks for", () => {
    const grid = qrCode("https://krikbuzz-live-production-ffdae962.up.railway.app/room/K7QXM");
    expect(grid).toHaveLength(37);
    const corner = (top: number, left: number) =>
      grid.slice(top, top + 7).map((row) =>
        row
          .slice(left, left + 7)
          .map(Number)
          .join(""),
      );
    const finder = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
    for (const [top, left] of [
      [0, 0],
      [0, 30],
      [30, 0],
    ] as const)
      expect(corner(top, left)).toEqual(finder);
  });

  it("does not make a code that it cannot hold", () => {
    expect(() => qrCode("x".repeat(107))).toThrow(RangeError);
  });
});
