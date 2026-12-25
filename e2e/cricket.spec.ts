import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type {
  GameSummary,
  PlayerPage,
  Rankings,
  StatsOverview,
  WorldMatch,
  WorldMatchPage,
  WorldScores,
} from "@krikbuzz/shared";
import { openLive, openMatches } from "./helpers";

const match = (id: string, stage: WorldMatch["stage"], more: Partial<WorldMatch> = {}): WorldMatch => ({
  ...{ id, league: "Test League", title: "Northland vs Southland, 1st T20I", venue: "Old Park", stage },
  ...{ status: "Southland need 12 runs in 9 balls", format: "T20", startsAt: Date.now(), seriesId: "s1" },
  ...{ isInternational: false, isWomen: false },
  teams: [
    { name: "Northland", code: "NOR", score: "171/6 (20)" },
    { name: "Southland", code: "SOU", score: "160/4 (18.3)" },
  ],
  ...more,
});
const world: WorldScores = {
  isConnected: true,
  updatedAt: Date.now(),
  matches: [
    match("live", "live"),
    match("over", "finished", { status: "Northland won by 3 runs" }),
    match("w", "finished", { league: "Women's League", isWomen: true, status: "Match tied" }),
  ],
};
const page1: WorldMatchPage = {
  video: null,
  ...{ match: world.matches[0]!, toss: "Northland won the toss and chose to bat", missing: null },
  updatedAt: Date.now(),
  innings: [
    {
      ...{ title: "Northland", score: "171/6 (20)", extras: 7 },
      batting: [
        { playerId: null, name: "A Stone", how: "c Reed b Hall", runs: 64, balls: 41, fours: 5, sixes: 3 },
      ],
      bowling: [{ playerId: null, name: "C Hall", overs: "4", maidens: 0, runs: 31, wickets: 2 }],
    },
  ],
};
const competition = {
  id: "t20i-men",
  name: "Men's T20Is",
  matches: 3000,
  from: "2005-02-17",
  to: "2026-12-20",
};
const stats: StatsOverview = { isReady: true, updatedAt: Date.now(), competitions: [competition] };
const stone = { playerId: "p1", name: "A Stone", team: "Northland", rating: 812, matches: 30 };
const rankings: Rankings = {
  competition,
  teams: [
    { teamId: "northland", name: "Northland", rating: 1702, matches: 90, form: ["W", "L", "W", "W", "T"] },
  ],
  batters: [stone, { ...stone, playerId: "p2", name: "B Wood", rating: 640 }],
  ...{ bowlers: [], allRounders: [] },
};
const player: PlayerPage = {
  ...{ id: "p1", name: "A Stone", team: "Northland", teamId: "northland" },
  records: [
    {
      ...{ competition: "Men's T20Is", matches: 30 },
      batting: {
        ...{ innings: 30, runs: 1010, balls: 700, outs: 25, highest: 101, isHighestNotOut: true },
        ...{ fifties: 7, hundreds: 1, fours: 90, sixes: 41 },
      },
      bowling: { innings: 2, balls: 24, runs: 30, wickets: 1, best: "1/12", fourWickets: 0 },
    },
  ],
  recent: [
    {
      ...{ gameId: "g1", date: "2026-12-20", competition: "Men's T20Is", against: "Southland" },
      ...{ batting: { runs: 44, balls: 30, isOut: false }, bowling: { overs: "2", runs: 12, wickets: 1 } },
    },
  ],
};
const other = { ...player, id: "p2", name: "B Wood" };
const game: GameSummary = {
  ...{ id: "g1", competitionId: "t20i-men", date: "2026-12-20", event: "Test Tour", venue: "Old Park" },
  result: "Northland won by 3 runs",
  teams: [
    { teamId: "northland", name: "Northland", score: "171/6 (20)", isWinner: true },
    { teamId: "southland", name: "Southland", score: "168/7 (20)", isWinner: false },
  ],
};

/** The test server has no provider and no statistics, so these pages get prepared answers. */
async function prepare(page: Page) {
  const answers: Record<string, unknown> = {
    "/api/world": world,
    "/api/world/matches/live": page1,
    "/api/stats": stats,
    "/api/stats/rankings/t20i-men": rankings,
    "/api/stats/players/p1": player,
    "/api/stats/players/p2": other,
    "/api/stats/games/g1": { game, innings: page1.innings },
    "/api/stats/search": { players: [{ id: "p2", name: "B Wood", team: "Northland" }], teams: [] },
  };
  await page.route(/\/api\/(world|stats)/, (route) => {
    const body = answers[new URL(route.request().url()).pathname];
    return body ? route.fulfill({ json: body }) : route.continue();
  });
}
async function expectNoFaults(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]!.html}`)).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

test("from the live match to a real scorecard and back", async ({ page }) => {
  await prepare(page);
  await openLive(page);
  await openMatches(page);
  await page.getByRole("link", { name: "Real matches today" }).click();
  await expect(page.getByRole("heading", { name: "Matches", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Live 1" })).toHaveAttribute("aria-pressed", "true");
  await expectNoFaults(page);

  await page.getByRole("button", { name: "Results 2" }).click();
  await page.getByRole("button", { name: "Women", exact: true }).click();
  await expect(page.getByRole("region", { name: "Women's League" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Test League" })).toHaveCount(0);

  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("button", { name: "Live 1" }).click();
  await page.getByRole("link", { name: /Northland.*Southland need/ }).click();
  await expect(page).toHaveURL(/\/matches\/live$/);
  await expect(page.getByRole("row", { name: /A Stone.*64 41 5 3/ })).toBeVisible();
  await expect(page).toHaveTitle(/Northland vs Southland/);
  await expectNoFaults(page);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Matches", level: 1 })).toBeVisible();
});

test("rankings lead to a player, who can be compared with another", async ({ page }) => {
  await prepare(page);
  await page.goto("/stats");
  await expect(page.getByRole("link", { name: /Northland.*1702/ })).toBeVisible();
  await expect(page.getByText(/not the rankings of the ICC/)).toBeAttached();
  await expectNoFaults(page);
  await page.getByRole("button", { name: "Batters" }).click();
  await page.getByRole("link", { name: /A Stone.*812/ }).click();
  await expect(page.getByRole("heading", { name: "A Stone", level: 1 })).toBeVisible();
  await expect(page.getByText("101*")).toBeVisible();
  await expectNoFaults(page);
  await page.getByRole("searchbox", { name: "Find a player to compare" }).fill("wood");
  await page.getByRole("button", { name: /B Wood/ }).click();
  await expect(page.getByRole("columnheader", { name: "B Wood" })).toBeVisible();
  await expectNoFaults(page);
  await page.getByRole("link", { name: /against Southland: 44 not out off 30/ }).click();
  await expect(page.getByRole("heading", { name: "Northland v Southland" })).toBeVisible();
  await expectNoFaults(page);
});

test("without a provider and without statistics, the pages say so", async ({ page }) => {
  await page.goto("/matches");
  await expect(page.getByText(/switched off on this server/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Stats" }).click();
  await expect(page.getByText(/counted for the first time/)).toBeVisible();
  await page.goto("/players/nobody");
  await expect(page.getByRole("alert")).toContainText("This player is not here.");
  await expectNoFaults(page);
});

test("an official stream plays in YouTube's own player, and otherwise the page says where to watch", async ({
  page,
}) => {
  await prepare(page);
  await page.route(/youtube-nocookie\.com/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>player</p>" }),
  );
  await page.goto("/matches/live");
  const watch = page.getByRole("region", { name: "Watch" });
  await expect(watch.getByRole("link")).toHaveCount(4);
  await expect(watch.getByRole("textbox")).toHaveCount(0);
  await expectNoFaults(page);

  await page.route("**/api/world/matches/live", async (route) => {
    const video = { youtubeId: "abcdefghij1", title: "Northland v Southland", channel: "Northland Cricket" };
    await route.fulfill({ json: { ...page1, video } });
  });
  await page.reload();
  const start = watch.getByRole("button", { name: /Watch the official stream.*Northland Cricket/ });
  // Nothing is loaded from YouTube before a fan asks for it.
  await expect(start).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expectNoFaults(page);
  await start.click();
  await expect(page.frameLocator("iframe").getByText("player")).toBeVisible();
});
