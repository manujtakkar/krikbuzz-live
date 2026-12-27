import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { bowl, openLive, openMenu, openTab } from "./helpers";

test("a player's card turns over, and shows this match", async ({ page }) => {
  await openLive(page);
  await openTab(page, "Players");
  const squads = page.getByRole("region", { name: "The squads" });
  await expect(squads.getByRole("listitem")).toHaveCount(11);
  await squads.getByRole("button", { name: "India" }).click();
  const card = squads.getByRole("button", { name: /Abhishek/ });
  await expect(card).toHaveAttribute("aria-expanded", "false");
  await card.click();
  await expect(card).toHaveAttribute("aria-expanded", "true");
  await expect(card).toContainText("Abhishek Sharma");
});

test("the camera changes, and the choice is remembered", async ({ page }) => {
  await openLive(page);
  await openMenu(page);
  // A computer without a graphics chip has the flat ground only, and offers no cameras.
  const camera = page.getByLabel("Camera");
  await page.waitForTimeout(1_500);
  test.skip((await camera.count()) === 0, "no 3D on this computer");
  await expect(page.getByTestId("stadium")).toBeVisible();
  for (const name of ["Bowler", "Batter", "Drone", "Auto", "Flat"]) await camera.selectOption(name);
  await expect(page.getByTestId("stadium")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^The ground after ball/ })).toBeVisible();
  await page.reload();
  await openMenu(page);
  await expect(camera).toHaveValue("flat");
  await expect(page.getByTestId("stadium")).toHaveCount(0);
});

test("without WebGL the flat ground is there", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: []) {
      return kind.startsWith("webgl") ? null : original.call(this, kind as "2d", ...rest);
    } as typeof original;
  });
  await openLive(page);
  await expect(page.getByTestId("stadium")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^The ground after ball/ })).toBeVisible();
});

test("a changed digit folds over on its plate, with the old digit on the front", async ({
  page,
  request,
}) => {
  await openLive(page);
  const board = () =>
    page.evaluate(() => {
      const digits = document.querySelector('[data-part="digits"]')!;
      const read = (part: string) =>
        [...digits.querySelectorAll(`.plate-leaf > ${part}`)].map((half) => half.textContent);
      const spoken = digits.previousElementSibling!.textContent!;
      return { spoken, front: read(".plate-lower"), back: read(".plate-upper") };
    });
  const before = await board();
  expect(before.back.join("")).toBe(before.spoken.replace(" for ", ""));
  await bowl(request, "1");
  await expect.poll(async () => (await board()).spoken).not.toBe(before.spoken);
  const { spoken, front, back } = await board();
  expect(back.join("")).toBe(spoken.replace(" for ", ""));
  const ones = spoken.split(" for ")[0]!.length - 1;
  expect(front[ones]).not.toBe(back[ones]);
});

test("the ground fills the screen, keeps the keyboard inside, and gives the page back", async ({ page }) => {
  await openLive(page);
  await page.getByRole("button", { name: "Full screen" }).click();
  const stage = page.getByRole("region", { name: "Full-screen stadium" });
  await expect(stage).toBeInViewport({ ratio: 1 });
  const size = await stage.evaluate((box) => [box.clientWidth - innerWidth, box.clientHeight - innerHeight]);
  expect(size).toEqual([0, 0]);
  const leave = stage.getByRole("button", { name: "Leave the full screen" });
  await expect(leave).toBeFocused();
  await expect(stage.getByRole("region", { name: "Score" })).toContainText("overs");
  await page.keyboard.press("Shift+Tab");
  await expect(stage.getByRole("button").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(leave).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).include(".theatre").analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]!.html}`)).toEqual([]);
  await leave.click();
  await expect(stage).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Full screen" })).toBeVisible();
});

test("the scorecard says who batted together, and the scoreboard where the first innings is heading", async ({
  page,
}) => {
  await openLive(page);
  const board = page.getByRole("region", { name: "Scoreboard" });
  await expect(board.getByText(/^(First innings, on course for about \d{2,3}|Need \d+ from)/)).toBeVisible({
    timeout: 25_000,
  });
  await openTab(page, "Scorecard");
  const pairs = page.locator("section", { has: page.getByRole("heading", { name: "Partnerships" }) });
  await expect(pairs.getByRole("listitem").first()).toContainText(/^.+ and .+\d+ \(\d+\)$/);
});
