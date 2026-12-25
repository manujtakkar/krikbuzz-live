import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { bowl, openLive, openMenu, openTab, seqs, status } from "./helpers";

// One after another, because every test sees the balls that the others bowl.
test.describe.configure({ mode: "default" });

const canvas = (page: Page) => page.getByTestId("effects");
const effectsSwitch = (page: Page) => page.getByRole("switch", { name: "Match effects" });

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
  // The cracks reach from the top of the page to the bottom. In this test the match bowls faster than the
  // app is made for, so its own next ball can take the place of the six. Then there is another six.
  await expect(async () => {
    await bowl(request, "6");
    const height = async () => {
      const area = await drawnArea(page);
      return area ? area.bottom - area.top : 0;
    };
    // The glass is there for a second only.
    await expect.poll(height, { intervals: [100], timeout: 3_000 }).toBeGreaterThan(500);
  }).toPass({ timeout: 20_000 });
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
  await openMenu(page);
  await expect(effectsSwitch(page)).toBeChecked();
  await effectsSwitch(page).click();
  await page.reload();
  await openMenu(page);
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
  await expect(async () => {
    await bowl(request, "wicket");
    await expect.poll(async () => (await seen()).shakes, { timeout: 3_000 }).toBeGreaterThan(before.shakes);
  }).toPass({ timeout: 20_000 });
  const after = await seen();
  expect(after.vibrations - before.vibrations).toBe(after.shakes - before.shakes);
  await waitForQuiet(page);
  // The page itself never gets wider, so it cannot start to scroll sideways.
  expect((await seen()).widest).toBe(360);
});

test("a tap without an account floats over every fan's ground and moves the noise meter", async ({
  page,
  browser,
}) => {
  const friend = await (await browser.newContext()).newPage();
  await Promise.all([openLive(page), openLive(friend)]);
  await waitForQuiet(page);
  const noise = (which: Page) => which.getByTestId("noise").getAttribute("data-level").then(Number);
  expect(await noise(friend)).toBe(0);
  await expect(async () => {
    await page.getByRole("button", { name: "Fire" }).click();
    // My own tap shows at once, without waiting for the server.
    await expect(canvas(page)).toBeVisible({ timeout: 300 });
    await expect(canvas(friend)).toBeVisible({ timeout: 2_500 });
    expect(await noise(friend)).toBeGreaterThan(0);
  }).toPass();
  await expect.poll(() => noise(friend)).toBe(0);
  await friend.context().close();
});

test("a wild crowd shows at most 25 emojis, and fewer on the tabs where fans type", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    const seen = Object.assign(window, { drawn: 0, most: 0 });
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.clearRect = function (...area) {
      seen.most = Math.max(seen.most, seen.drawn);
      seen.drawn = 0;
      return clearRect.apply(this, area);
    };
    CanvasRenderingContext2D.prototype.fillText = function (...text) {
      if (/\p{Extended_Pictographic}/u.test(text[0])) seen.drawn++;
      return fillText.apply(this, text);
    };
  });
  await openLive(page);
  const fans = Array.from(
    { length: 20 },
    () => new WebSocket(`${baseURL!.replace("http", "ws")}/ws?matchId=demo`),
  );
  await Promise.all(fans.map((fan) => new Promise((resolve) => (fan.onopen = resolve))));
  const taps = setInterval(() => {
    for (const fan of fans) fan.send(JSON.stringify({ type: "reaction", reaction: "clap" }));
  }, 250);
  const most = () => page.evaluate(() => (window as unknown as { most: number }).most);
  await expect.poll(most).toBeGreaterThan(15);
  await page.waitForTimeout(1_500);
  expect(await most()).toBeLessThanOrEqual(25);
  await openTab(page, "Chat");
  await page.evaluate(() => Object.assign(window, { most: 0, drawn: 0 }));
  await expect.poll(most).toBeGreaterThan(3);
  await page.waitForTimeout(1_500);
  expect(await most()).toBeLessThanOrEqual(8);
  clearInterval(taps);
  fans.forEach((fan) => fan.close());
});

/** A fan with an account, who has called this over of the match. */
async function fanWithCall(
  request: APIRequestContext,
  name: string,
  call: { innings: number; over: number; bucket: string },
) {
  const account = { name, email: `${randomUUID()}@example.com`, password: "correct-horse" };
  const session = await (await request.post("/api/auth/signup", { data: account })).json();
  const headers = { authorization: `Bearer ${session.token}` };
  const answer = await request.post("/api/matches/demo/predictions", { headers, data: call });
  expect(answer.status()).toBe(201);
  return session as { token: string; user: { id: string } };
}

/** The over after the next one, so there is time to call it. Near the end of an innings it waits for the next. */
async function overToCall(request: APIRequestContext) {
  for (;;) {
    const { state } = (await (await request.get("/api/matches/demo")).json()).snapshot;
    const innings = state.innings.at(-1);
    const over = innings.overs.at(-1)?.over ?? 0;
    if (over <= 17 && innings.wickets < 8 && !innings.complete) {
      return { innings: innings.number, over: over + 2 };
    }
    await bowl(request, "1");
  }
}

/** Opens the app as this fan, and notes everything that an effect draws, moves or says. */
async function openAs(browser: Browser, session: object, tab: string, { withEffects = true } = {}) {
  const page = await (await browser.newContext()).newPage();
  await page.addInitScript(
    ([saved, isOn]) => {
      localStorage.setItem("krikbuzz.session", saved);
      localStorage.setItem("krikbuzz.effects", isOn);
      const seen = Object.assign(window, { drawn: [""], confetti: 0, climbed: 0, said: [""] });
      const { fillText, fillRect } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.fillText = function (...text) {
        // The effects are drawn in the page. The big screen of the stadium is a canvas outside it.
        if (this.canvas.isConnected && !seen.drawn.includes(text[0])) seen.drawn.push(text[0]);
        return fillText.apply(this, text);
      };
      CanvasRenderingContext2D.prototype.fillRect = function (...area) {
        if (this.canvas.isConnected) seen.confetti++;
        return fillRect.apply(this, area);
      };
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...values: Parameters<typeof animate>) {
        if (this.matches("tr[data-row]") && this.textContent!.includes("(you)")) {
          const [from] = (values[0] as { transform: string[] }).transform;
          seen.climbed = Math.max(seen.climbed, parseFloat(from!.replace("translateY(", "")));
        }
        return animate.apply(this, values);
      };
      new MutationObserver(() => {
        const text = document.querySelector('[data-testid="my-result"]')?.textContent ?? "";
        if (text && text !== seen.said.at(-1)) seen.said.push(text);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    },
    [JSON.stringify(session), withEffects ? "on" : "off"] as const,
  );
  await page.goto("/");
  await expect(status(page)).toHaveText("Live", { timeout: 15_000 });
  await openTab(page, tab);
  const seen = () =>
    page.evaluate(() => {
      const { drawn, confetti, climbed, said } = window as unknown as {
        drawn: string[];
        confetti: number;
        climbed: number;
        said: string[];
      };
      return { drawn: drawn.slice(1), confetti, climbed, said: said.slice(1) };
    });
  return { page, seen };
}

test("a decided prediction turns over its card, is said once, and lifts the fan on the leaderboard", async ({
  browser,
  request,
}) => {
  const call = await overToCall(request);
  // Whatever the over brings, one of these two gets fewer points than this fan, who calls the middle.
  await fanWithCall(request, "Low", { ...call, bucket: "0-5" });
  await fanWithCall(request, "High", { ...call, bucket: "11+" });
  const me = await fanWithCall(request, "Middle", { ...call, bucket: "6-10" });
  const [live, predict, quiet] = await Promise.all([
    openAs(browser, me, "Live"),
    openAs(browser, me, "Predict"),
    openAs(browser, me, "Chat", { withEffects: false }),
  ]);
  const { page } = predict;
  const mine = page.getByRole("listitem").filter({ hasText: `innings ${call.innings}, over ${call.over}:` });
  await expect(mine).toContainText("Waiting");
  expect((await live.seen()).said).toEqual([]);

  while ((await predict.seen()).said.length === 0) await bowl(request, "1");
  await expect(mine).toContainText(/\d+ runs, \+\d+$/);
  const outcome = await mine.locator("span").last().textContent();
  const [, runs, points] = outcome!.match(/^(\d+) runs, \+(\d+)$/)!;

  for (const each of [live, predict]) {
    await expect.poll(async () => (await each.seen()).drawn).toContain(`+${points} points`);
    const { drawn, confetti } = await each.seen();
    const at = (text: string) => drawn.findIndex((one) => one.startsWith(text));
    // My call comes first, and then what the over brought.
    expect(at("Your call")).toBeGreaterThanOrEqual(0);
    expect(at("6–10")).toBeLessThan(at(`+${points} points`));
    expect(at(`${runs} runs (`)).toBeGreaterThan(at("Your call"));
    expect(at("Rank")).toBeGreaterThanOrEqual(0);
    expect(confetti > 0).toBe(points === "10");
  }
  // The row of this fan came from further down.
  expect((await predict.seen()).climbed).toBeGreaterThan(20);

  // Without effects nothing is drawn, but the result is still told.
  await openTab(quiet.page, "Predict");
  await expect(quiet.page.getByText(`${runs} runs, +${points}`).first()).toBeVisible();
  expect(await quiet.seen()).toMatchObject({ drawn: [], confetti: 0, climbed: 0 });
  for (const each of [live, predict, quiet]) {
    const { said } = await each.seen();
    expect(said).toEqual([
      `Your prediction for over ${call.over}: you said 6 to 10, it was ${runs}. You get ${points} points.`,
    ]);
    await each.page.context().close();
  }
});
