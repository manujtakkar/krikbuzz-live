import { expect, test } from "@playwright/test";
import { openLive } from "./helpers";

// The only test that draws the 3D stadium. It has a file of its own, because the browser of the others has no 3D.
test.use({ hasTouch: true, isMobile: true, launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

test("3D, 9D and VR fill the screen sideways on a phone that is held upright", async ({ page }) => {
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
    window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 10, beta: 5, gamma: -80 })),
  );
  await expect(stage.getByRole("status")).toHaveText("Turn your phone to look around.");
  await stage.getByRole("button", { name: /^VR/ }).click();
  await expect(stage.getByRole("region", { name: "Score" })).toHaveCount(0);
  await expect(stage.getByRole("status")).toContainText("VR headset");
  await stage.getByRole("button", { name: "Leave the full screen" }).click();
  await expect(page.getByTestId("stadium")).toBeVisible();
  await expect(stage).toHaveCount(0);
});
