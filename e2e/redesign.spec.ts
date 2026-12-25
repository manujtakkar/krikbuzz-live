import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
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
  for (const name of ["TV", "Bowler", "Batter", "Drone", "Auto"]) {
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

test.describe("on a phone that is held upright", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("3D, 9D and VR fill the screen sideways", async ({ page }) => {
    await page.addInitScript(() => {
      // Draws without a graphics chip, on a clock so slow that no picture is late. And this phone, like an
      // iPhone, has no full screen for a page.
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        kind: string,
        options?: object,
      ) {
        return original.call(
          this,
          kind as "webgl",
          options && { ...options, failIfMajorPerformanceCaveat: false },
        );
      } as typeof original;
      const [now, frame] = [performance.now.bind(performance), requestAnimationFrame.bind(window)];
      performance.now = () => now() / 12;
      window.requestAnimationFrame = (draw) => frame((time) => draw(time / 12));
      Element.prototype.requestFullscreen = () => Promise.reject(new Error("not here"));
    });
    await openLive(page);
    await expect(page.getByTestId("stadium")).toBeVisible();
    await page.getByRole("button", { name: "Full screen" }).click();
    const stage = page.getByRole("region", { name: "Full-screen stadium" });
    // Wider than high for the fan who turns the phone, and still the whole screen.
    const { inside, outside, screen } = await stage.evaluate((box) => {
      const { x, y, width, height } = box.getBoundingClientRect();
      return {
        inside: [box.clientWidth, box.clientHeight],
        outside: [x, y, width, height].map(Math.round),
        screen: [0, 0, innerWidth, innerHeight],
      };
    });
    expect(inside[0]).toBeGreaterThan(inside[1]!);
    expect(outside).toEqual(screen);

    const cameras = stage.getByRole("group", { name: "Camera" }).getByRole("button");
    await expect(cameras).toHaveCount(6);
    await stage.getByRole("button", { name: /^9D/ }).click();
    await expect(cameras).toHaveCount(3);
    await expect(stage.getByRole("status")).toHaveText("Drag to look around.");
    await page.evaluate(() =>
      window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientation", { alpha: 10, beta: 5, gamma: -80 }),
      ),
    );
    await expect(stage.getByRole("status")).toHaveText("Turn your phone to look around.");
    await stage.getByRole("button", { name: /^VR/ }).click();
    await expect(stage.getByRole("region", { name: "Score" })).toHaveCount(0);
    await expect(stage.getByRole("status")).toContainText("VR headset");
    await stage.getByRole("button", { name: "Leave the full screen" }).click();
    await expect(page.getByTestId("stadium")).toBeVisible();
    await expect(stage).toHaveCount(0);
  });
});
