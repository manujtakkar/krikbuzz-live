import { expect, test } from "@playwright/test";
import type { WorldScores } from "@krikbuzz/shared";
import { bowl, openLive, openTab } from "./helpers";

test("a player's card turns over, and shows this match", async ({ page }) => {
  await openLive(page);
  await openTab(page, "Players");
  const squads = page.getByRole("region", { name: "The squads" });
  await expect(squads.getByRole("listitem")).toHaveCount(11);
  await squads.getByRole("button", { name: "Harbour Herons" }).click();
  const card = squads.getByRole("button", { name: /Barodkar/ });
  await expect(card).toHaveAttribute("aria-expanded", "false");
  await card.click();
  await expect(card).toHaveAttribute("aria-expanded", "true");
  await expect(card).toContainText("Nikhil Barodkar");
});

test("the camera changes, and the choice is remembered", async ({ page }) => {
  await openLive(page);
  // A computer without a graphics chip has the flat ground only, and offers no cameras.
  const camera = page.getByRole("button", { name: /^TV camera\. Change/ });
  await page.waitForTimeout(1_500);
  test.skip((await camera.count()) === 0, "no 3D on this computer");
  await expect(page.getByTestId("stadium")).toBeVisible();
  for (const name of ["TV", "Batter", "Drone"]) {
    await page.getByRole("button", { name: new RegExp(`^${name} camera`) }).click();
  }
  await expect(page.getByTestId("stadium")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^The ground after ball/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Flat camera/ })).toBeVisible();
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

test("real matches are listed by league when the server has them, and not otherwise", async ({ page }) => {
  const button = page.getByRole("button", { name: /Around the world/ });
  await openLive(page);
  await expect(button).toHaveCount(0);
  const teams = [
    { name: "Northland", code: "NOR", score: "171/6 (20)" },
    { name: "Southland", code: "SOU", score: null },
  ];
  const world: WorldScores = {
    isConnected: true,
    updatedAt: Date.now(),
    matches: [
      { id: "a", league: "Test League", title: "", status: "Innings break", venue: "", stage: "live", teams },
    ],
  };
  await page.route("**/api/world", (route) => route.fulfill({ json: world }));
  await page.reload();
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Around the world" });
  await expect(dialog.getByRole("heading", { name: "Test League" })).toBeVisible();
  await expect(dialog).toContainText("171/6 (20)");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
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
