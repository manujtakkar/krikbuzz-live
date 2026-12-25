import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const status = (page: Page) => page.getByTestId("connection");
export const rows = (page: Page) => page.locator("article[data-seq]");
export const seqs = (page: Page) =>
  rows(page).evaluateAll((all) => all.map((row) => Number((row as HTMLElement).dataset.seq)));
export const openTab = (page: Page, name: string) => page.getByRole("tab", { name }).click();

export async function openLive(page: Page, path = "/") {
  await page.goto(path);
  await expect(status(page)).toHaveText(path === "/" ? "Live" : "Replay", { timeout: 15_000 });
  await expect(rows(page).first()).toBeVisible();
}

/** Until a reload can come from the service worker, as it has to without a network. */
export async function installed(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

export async function signUp(page: Page, name: string) {
  await openMenu(page);
  await page.getByRole("button", { name: "Log in" }).click();
  await fillSignUp(page, name);
  // The menu is closed, so its button is there but not shown.
  await expect(page.locator("#menu")).toContainText("Log out");
}

/** What a fan needs once, such as the effects switch and the alerts, is behind this button. */
export const openMenu = (page: Page) => page.getByRole("button", { name: "Menu" }).click();

export async function fillSignUp(page: Page, name: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}-${randomUUID()}@example.com`);
  await page.getByLabel(/Password/).fill("correct-horse");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
}

export async function adminHeaders(request: APIRequestContext) {
  const admin = { email: "admin@example.com", password: "admin-password-1" };
  const { token } = await (await request.post("/api/auth/login", { data: admin })).json();
  return { authorization: `Bearer ${token}` };
}

/** Every match with its score is behind this button. */
export const openMatches = (page: Page) => page.getByRole("button", { name: "Matches" }).click();
/** The list starts with the last few balls. */
export const showAllBalls = (page: Page) => page.getByRole("button", { name: "Show more balls" }).click();

/** Bowls a real ball with this outcome, which every open page then gets live. */
export async function bowl(request: APIRequestContext, outcome: string) {
  const headers = await adminHeaders(request);
  const response = await request.post("/api/matches/demo/simulate", { headers, data: { outcome } });
  expect(response.ok()).toBe(true);
}
