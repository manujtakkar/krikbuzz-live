import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { bowl, openLive, rows } from "./helpers";

const problems = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("a changed ball changes the win chance, and the match is played on to an end", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/what-if");
  await expect(page.getByRole("heading", { name: "Hardik to Miller, 19.1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wicket", exact: true })).toBeDisabled();
  expect(await problems(page)).toEqual([]);
  await page.getByRole("button", { name: "Six", exact: true }).click();
  const chance = page.getByTestId("new-chance");
  await expect(chance).toHaveText(/^5\d%$/);
  await expect(page).toHaveURL(/was=6/);
  expect(await fits(page)).toBe(true);
  expect(await problems(page)).toEqual([]);

  // The link shows the same thing to somebody else.
  const before = await chance.textContent();
  await page.reload();
  await expect(chance).toHaveText(before!);

  await page.getByRole("button", { name: "Play it out" }).click();
  await expect(page.getByRole("status").filter({ hasText: /won by|Tied/ })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("button", { name: "Play another ending" })).toBeVisible();
});

test("any ball can be chosen", async ({ page }) => {
  await page.goto("/what-if/ind-pak-2022");
  await page.getByText("Any other ball").click();
  await page.getByLabel("Innings").selectOption({ label: "Pakistan" });
  await page.getByLabel("Over", { exact: true }).selectOption("2");
  await expect(page.getByRole("heading", { name: /1\.1$/ })).toBeVisible();
  await page.getByRole("button", { name: "Six", exact: true }).click();
  await expect(page.getByTestId("new-chance")).toBeVisible();
});

test("a big moment of the live match can be changed while the match goes on", async ({ page, request }) => {
  await openLive(page);
  await bowl(request, "6");
  const six = rows(page)
    .filter({ hasText: /what if/i })
    .first();
  await six.getByRole("link", { name: /What if ball/ }).click();
  await expect(page).toHaveURL(/\/what-if\/demo\?round=\d+&ball=/);
  await page
    .getByRole("button", { name: "Wicket", exact: true })
    .or(page.getByRole("button", { name: "Six", exact: true }))
    .and(page.locator(":enabled"))
    .first()
    .click();
  await expect(page.getByTestId("new-chance")).toHaveText(/%$/);
});

test("the graph chooses a ball with the arrow keys", async ({ page }) => {
  await page.goto("/what-if");
  const slider = page.getByRole("slider", { name: "Choose a ball" });
  await expect(slider).toHaveAttribute("aria-valuetext", /^19\.1, Miller is out/);
  await slider.press("ArrowRight");
  await expect(page.getByRole("heading", { name: /, 19\.2$/ })).toBeVisible();
});

test("the highlights play one after another, and end with a card to share", async ({ page }) => {
  await page.goto("/highlights/ind-sa-2024");
  await page.getByRole("button", { name: "Play the highlights" }).click();
  await expect(page.getByRole("img", { name: "Clip 2 of 8" })).toBeVisible({ timeout: 20_000 });
  expect(await fits(page)).toBe(true);
  expect(await problems(page)).toEqual([]);
  const next = page.getByRole("button", { name: "Next" });
  while (await next.isVisible()) await next.click().catch(() => {});
  await expect(page.getByRole("heading", { name: "Arshdeep Singh" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share this card" }).click();
  expect((await download).suggestedFilename()).toBe("player-of-the-match.png");
  expect(await problems(page)).toEqual([]);
});

test("friends scan, join with a name, predict, and the big screen ranks them", async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000);
  const screen = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await screen.goto("/room");
  await expect(screen.getByRole("heading", { name: "Play with friends" })).toBeVisible();
  expect(await problems(screen)).toEqual([]);
  await screen.getByRole("button", { name: "Open a room on this screen" }).click();
  await expect(screen).toHaveURL(/\/room\/\w{5}\/screen$/);
  const code = screen.url().split("/")[4]!;
  await expect(screen.getByRole("img", { name: new RegExp(`QR code for .*/room/${code}`) })).toBeVisible();

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(`/room/${code}`);
  await phone.getByLabel("Your name").fill("Asha");
  expect(await problems(phone)).toEqual([]);
  await phone.getByRole("button", { name: "Start playing" }).click();
  await expect(phone.getByRole("tab", { name: "Predict" })).toHaveAttribute("aria-selected", "true");
  await expect(phone.getByRole("heading", { name: `Room ${code}` })).toBeVisible();
  await expect(phone.getByRole("cell", { name: "Asha (you)" }).first()).toBeVisible();

  const ranking = screen.getByRole("list", { name: "Ranking" });
  await expect(ranking).toContainText("Asha");
  const bands = phone.getByRole("group", { name: /How many runs/ }).getByRole("button");
  // An over lasts only six seconds here, so the first try can come too late for the big screen.
  await expect(async () => {
    await bands.nth(1).click({ timeout: 1_000 });
    await expect(ranking).toContainText("has predicted", { timeout: 4_000 });
  }).toPass({ timeout: 40_000 });
  for (let ball = 0; ball < 6; ball++) await bowl(request, "1");
  await expect(ranking).toContainText(/Asha.*(10|3)$/, { timeout: 15_000 });
  expect(await problems(screen)).toEqual([]);
});

test("a code that belongs to no room says so", async ({ page }) => {
  await page.goto("/room/ZZZZZ");
  await expect(page.getByRole("heading", { name: "There is no room ZZZZZ" })).toBeVisible();
});
