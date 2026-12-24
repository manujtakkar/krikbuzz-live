import { expect, it } from "vitest";
import { routeAt } from "../src/cricket/router";

it("knows the pages of real cricket, and leaves every other address alone", () => {
  expect(routeAt("/matches")).toEqual({ page: "matches", id: null });
  expect(routeAt("/matches/")).toEqual({ page: "matches", id: null });
  expect(routeAt("/matches/a%2Fb")).toEqual({ page: "matches", id: "a/b" });
  expect(routeAt("/players/ba607b88")).toEqual({ page: "players", id: "ba607b88" });
  for (const path of ["/", "/m/ind-sa-2024", "/proof", "/players", "/teams/a/b", "/matches/%E0%A4%A"])
    expect(routeAt(path), path).toBeNull();
});
