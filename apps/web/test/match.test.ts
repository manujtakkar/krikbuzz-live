import { describe, expect, it } from "vitest";
import { DEMO_MATCH, MATCHES, pathOf } from "@krikbuzz/shared";
import { matchAt } from "../src/lib/currentMatch";
import { teamColor } from "../src/lib/match";

describe("the match of a page", () => {
  it("is found by its address, with or without a slash at the end", () => {
    expect(matchAt("/")).toBe(DEMO_MATCH);
    for (const match of MATCHES) {
      expect(matchAt(pathOf(match.id))).toBe(match);
      expect(matchAt(`${pathOf(match.id)}/`.replace("//", "/"))).toBe(match);
    }
  });

  it("is missing at any other address", () => {
    for (const path of ["/m/unknown", "/m/", "/m/demo", "/m", "/proof", "/ind-sa-2024"]) {
      expect(matchAt(path), path).toBeNull();
    }
  });
});

describe("the colours of the teams", () => {
  it("are orange and blue in every match, and blue for India", () => {
    for (const { teams, record } of MATCHES) {
      expect(teams.map((team) => teamColor(team.id))).toEqual(["#ff8a3d", "#4cc3ff"]);
      if (record) expect(teams[1].name).toBe("India");
    }
  });
});
