import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { adminHeaders, openLive, openTab, seqs, status } from "./helpers";

// One after another, because every test sees the balls that the others bowl.
test.describe.configure({ mode: "default" });

const canvas = (page: Page) => page.getByTestId("effects");
const effectsSwitch = (page: Page) => page.getByRole("switch", { name: "Match effects" });

/** Bowls a real ball with this outcome, which every open page then gets live. */
async function bowl(request: APIRequestContext, outcome: string) {
  const headers = await adminHeaders(request);
  const response = await request.post("/api/matches/demo/simulate", { headers, data: { outcome } });
  expect(response.ok()).toBe(true);
}

/** The part of the screen that has something drawn on it now, or null. */
const drawnArea = (page: Page) =>
  canvas(page).evaluate((node) => {
    const element = node as HTMLCanvasElement;
    const { width, height } = element;
    if (element.hidden || width === 0) return null;
    const { data } = element.getContext("2d")!.getImageData(0, 0, width, height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        if (data[(y * width + x) * 4 + 3] === 0) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
      }
    }
    const scale = width / element.clientWidth;
    return right < 0
      ? null
      : { left: left / scale, top: top / scale, right: right / scale, bottom: bottom / scale };
  });

/** Other tests bowl sixes too, so this waits until the page is quiet. */
const waitForQuiet = (page: Page) => expect(canvas(page)).toBeHidden();

test("a six breaks the glass of the whole screen, and a tap still goes through", async ({
  page,
  request,
}) => {
  await openLive(page);
  await waitForQuiet(page);
  await bowl(request, "6");
  await expect(canvas(page)).toBeVisible();
  // The cracks reach from the top of the page to the bottom.
  await expect
    .poll(async () => {
      const area = await drawnArea(page);
      return area ? area.bottom - area.top : 0;
    })
    .toBeGreaterThan(500);
  await page.getByRole("tab", { name: "Scorecard" }).click();
  await expect(page.getByRole("tab", { name: "Scorecard" })).toHaveAttribute("aria-selected", "true");
  await waitForQuiet(page);
});

test("the effect stays inside the scoreboard while a fan types", async ({ page, request }) => {
  await openLive(page);
  await openTab(page, "Ask");
  await waitForQuiet(page);
  const score = (await page.getByRole("region", { name: "Scoreboard" }).boundingBox())!;
  await bowl(request, "6");
  await expect(canvas(page)).toBeVisible();
  const box = page.getByRole("textbox");
  const areas = [];
  for (const letter of "who is batting?") {
    await box.press(letter === " " ? "Space" : letter);
    const area = await drawnArea(page);
    if (area) areas.push(area);
  }
  await expect(box).toHaveValue("who is batting?");
  expect(areas.length).toBeGreaterThan(3);
  expect(Math.min(...areas.map((area) => area.top))).toBeGreaterThanOrEqual(Math.floor(score.y) - 1);
  expect(Math.max(...areas.map((area) => area.bottom))).toBeLessThanOrEqual(score.y + score.height + 1);
});

test("sixes from before the page was opened, or from a lost connection, play nothing", async ({
  page,
  context,
  request,
}) => {
  await bowl(request, "6");
  // Every time the canvas is shown is counted, however short.
  await page.addInitScript(() => {
    const counter = Object.assign(window, { shown: 0 });
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        if (target instanceof HTMLCanvasElement && !target.hidden) counter.shown++;
      }
    }).observe(document, { subtree: true, attributeFilter: ["hidden"] });
  });
  await openLive(page);
  await context.setOffline(true);
  await expect(status(page)).toHaveText("Offline");
  const left = Math.max(...(await seqs(page)));
  await bowl(request, "6");
  await context.setOffline(false);
  await expect(status(page)).toHaveText("Live");
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(left + 1);
  await expect(page.getByText(/^You missed/)).toBeVisible();
  const { shown, isSix } = await page.evaluate(() => ({
    shown: (window as unknown as { shown: number }).shown,
    isSix: [...document.querySelectorAll("article[data-seq]")].some((row) =>
      row.textContent?.startsWith("66"),
    ),
  }));
  expect(isSix).toBe(true);
  expect(shown).toBe(0);
});

test("one switch turns the effects off, and the choice is remembered", async ({ page, request }) => {
  await openLive(page);
  await expect(effectsSwitch(page)).toBeChecked();
  await effectsSwitch(page).click();
  await page.reload();
  await expect(effectsSwitch(page)).not.toBeChecked();
  await expect(status(page)).toHaveText("Live");
  const before = Math.max(...(await seqs(page)));
  await bowl(request, "6");
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(before + 1);
  await expect(canvas(page)).toBeHidden();
  // The ground shows the moment itself then.
  await effectsSwitch(page).click();
  await bowl(request, "6");
  await expect(canvas(page)).toBeVisible();
});

test("with less motion the scoreboard only gets a frame and a word that stand still", async ({
  browser,
  request,
}) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await openLive(page);
  const picture = () => canvas(page).evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  // Again if the match itself had a big moment in between, which changes the word.
  await expect(async () => {
    await waitForQuiet(page);
    await bowl(request, "6");
    await expect(canvas(page)).toBeVisible();
    const first = await picture();
    await page.waitForTimeout(500);
    await expect(canvas(page)).toBeVisible();
    expect((await picture()) === first).toBe(true);
  }).toPass();
  const score = (await page.getByRole("region", { name: "Scoreboard" }).boundingBox())!;
  const area = (await drawnArea(page))!;
  expect(area.top).toBeGreaterThanOrEqual(Math.floor(score.y) - 1);
  expect(area.bottom).toBeLessThanOrEqual(score.y + score.height + 1);
  await waitForQuiet(page);
  await page.context().close();
});

test("a wicket shatters the stumps, shakes the scoreboard and makes a phone vibrate", async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    const seen = Object.assign(window, { shakes: 0, vibrations: 0, widest: 0 });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...values: Parameters<typeof animate>) {
      if (this.getAttribute("aria-label") === "Scoreboard") seen.shakes++;
      return animate.apply(this, values);
    };
    navigator.vibrate = () => Boolean(++seen.vibrations);
    const measure = () => {
      seen.widest = Math.max(seen.widest, document.documentElement.scrollWidth);
      requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
  });
  await openLive(page);
  await waitForQuiet(page);
  // Browsers let a page vibrate only after a tap.
  await openTab(page, "Chat");
  const seen = () =>
    page.evaluate(() => {
      const { shakes, vibrations, widest } = window as unknown as Record<string, number>;
      return { shakes: shakes!, vibrations: vibrations!, widest };
    });
  const before = await seen();
  await bowl(request, "wicket");
  await expect(canvas(page)).toBeVisible();
  await expect.poll(async () => (await seen()).shakes).toBeGreaterThan(before.shakes);
  const after = await seen();
  expect(after.vibrations - before.vibrations).toBe(after.shakes - before.shakes);
  await waitForQuiet(page);
  // The page itself never gets wider, so it cannot start to scroll sideways.
  expect((await seen()).widest).toBe(360);
});
