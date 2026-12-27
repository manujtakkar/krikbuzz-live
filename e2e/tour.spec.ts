import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installed, openLive, openMenu, status } from "./helpers";

// A first visit, with nothing stored.
test.use({ storageState: { cookies: [], origins: [] } });

const tour = (page: Page) => page.getByRole("dialog");
/** Half faded in, a text has too little contrast. */
const settle = (page: Page) =>
  tour(page).evaluate((box) =>
    Promise.all(box.getAnimations({ subtree: true }).map((each) => each.finished.catch(() => {}))),
  );
const press = (page: Page, name: string) => tour(page).getByRole("button", { name }).click();

test("the first visit starts with the tour, and it does not come back after Skip", async ({ page }) => {
  await page.goto("/");
  await expect(tour(page)).toBeVisible();
  await press(page, "Skip");
  await expect(tour(page)).toBeHidden();
  await expect(status(page)).toHaveText("Live", { timeout: 15_000 });
  await openLive(page);
  await expect(tour(page)).toBeHidden();
  // Somebody who skipped it finds it in the menu.
  await openMenu(page);
  await page.getByRole("button", { name: "Tour and all features" }).click();
  await expect(tour(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour(page)).toBeHidden();
});

test("every slide has its picture and can be read by everybody, and nothing is cut off", async ({ page }) => {
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [740, 360],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/?tour");
    for (let slide = 0; slide < 5; slide++) {
      const picture = tour(page).getByRole("img");
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
        .toBe(960);
      await expect(picture).toBeInViewport({ ratio: 0.98 });
      await expect(tour(page).getByRole("heading")).toBeInViewport({ ratio: 1 });
      await expect(tour(page).getByRole("button", { name: "Next" })).toBeInViewport({ ratio: 1 });
      if (width === 360) {
        await settle(page);
        const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
        expect(violations.map(({ id, nodes }) => `${id} ${nodes[0]?.html}`)).toEqual([]);
      }
      await press(page, "Next");
    }
    await expect(tour(page).getByRole("heading", { name: "All features" })).toBeVisible();
    const tooWide = await tour(page).evaluate((box) => box.scrollWidth > box.clientWidth);
    expect(tooWide).toBe(false);
  }
});

test("the list of features opens a tab of the match, and every page that it names", async ({ page }) => {
  await page.goto("/");
  await press(page, "All features");
  await press(page, "Predict");
  await expect(tour(page)).toBeHidden();
  await expect(page.getByRole("tab", { name: "Predict" })).toHaveAttribute("aria-selected", "true");

  await page.goto("/?tour");
  await press(page, "All features");
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
  expect(violations.map(({ id, nodes }) => `${id} ${nodes[0]?.html}`)).toEqual([]);
  const addresses = await tour(page)
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(addresses).toHaveLength(8);
  for (const address of addresses) {
    await page.goto(address);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    await expect(page.getByText("This match does not exist")).toHaveCount(0);
  }
});

test("a finger and the arrow keys turn the slides", async ({ page }) => {
  await page.goto("/");
  const title = tour(page).getByRole("heading");
  await expect(title).toHaveText("Cricket in a 3D stadium");
  const swipe = (from: number, to: number) =>
    tour(page).evaluate(
      (box, [start, end]) => {
        const finger = (clientX: number) => new Touch({ identifier: 1, target: box, clientX, clientY: 300 });
        box.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [finger(start!)] }));
        box.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [finger(end!)] }));
      },
      [from, to],
    );
  await swipe(300, 80);
  await expect(title).toHaveText("Call the next over");
  await swipe(80, 300);
  await expect(title).toHaveText("Cricket in a 3D stadium");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(title).toHaveText("AI that sticks to the facts");
});

test("a link to one tab, and a link to another match, go straight there", async ({ page }) => {
  await page.goto("/?tab=Predict");
  await expect(page.getByRole("tab", { name: "Predict" })).toHaveAttribute("aria-selected", "true");
  await expect(tour(page)).toBeHidden();
  await openLive(page, "/m/ind-sa-2024");
  await expect(tour(page)).toBeHidden();
});

test("offline, a first tour does not stand in the way of the saved scorecard", async ({ page, context }) => {
  await page.goto("/");
  await press(page, "Skip");
  await expect(status(page)).toHaveText("Live", { timeout: 15_000 });
  await installed(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Scorecard" })).toBeVisible();
  await expect(tour(page)).toBeHidden();
});
