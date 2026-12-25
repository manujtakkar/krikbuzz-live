import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  adminHeaders,
  fillSignUp,
  installed,
  openLive,
  openTab,
  rows,
  seqs,
  signUp,
  status,
  openMatches,
  openMenu,
  showAllBalls,
} from "./helpers";

const TABS = ["Live", "Predict", "Chat", "Scorecard", "Players", "Ask"];
/** Decides what happens to the next WebSockets of a page: "hang" never opens, "fail" closes unopened. */
type Fate = "hang" | "fail";
const nextSockets = (page: Page, fates: Fate[]) =>
  page.evaluate((list) => Object.assign(window, { fates: list }), fates);

async function controlSockets(page: Page, fates: Fate[]) {
  await page.addInitScript((list) => {
    const Real = window.WebSocket;
    const control = Object.assign(window, { fates: list });
    window.WebSocket = new Proxy(Real, {
      construct(_, [url]: [string]) {
        const fate = control.fates.shift();
        if (!fate) return new Real(url);
        const socket = { readyState: Real.CONNECTING, onclose: () => {}, close() {}, send() {} };
        if (fate === "fail") setTimeout(() => socket.onclose(), 20);
        return socket;
      },
    });
  }, fates);
}

async function expectAccessible(page: Page, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((each) => `${name}: ${each.id} ${each.nodes[0]?.html}`)).toEqual([]);
}

test("a visitor watches live balls without an account", async ({ page }) => {
  await openLive(page);
  const before = Math.max(...(await seqs(page)));
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(before + 1);
  await expect(page.getByRole("region", { name: "Scoreboard" })).toContainText("Run rate");
  await expect(page.getByText("Bowl a ball now")).toHaveCount(0);
});

test("a fan signs up, predicts, chats and asks", async ({ page }) => {
  await openLive(page);
  await openTab(page, "Predict");
  await page.getByRole("button", { name: "11+" }).click();
  await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
  await page.keyboard.press("Escape");
  await signUp(page, "Kavya");

  await expect(async () => {
    await page.getByRole("button", { name: "11+" }).click({ timeout: 1_000 });
    await expect(page.getByText(/11\+/).nth(1)).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(page.getByText(/Kavya \(you\)/)).toBeVisible({ timeout: 25_000 });

  await openTab(page, "Chat");
  const box = page.getByRole("textbox", { name: "Message" });
  await box.fill("<img src=x onerror=alert(1)> what a match");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("list", { name: /Messages/ })).toContainText("<img src=x onerror=alert(1)>");
  await box.fill("you f***ing idiot");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "breaks the chat rules" })).toBeVisible();

  await openTab(page, "Ask");
  await page.getByRole("button", { name: "What's the score?" }).click();
  const answers = page.getByRole("region", { name: "Answers" });
  await expect(answers).toContainText(/\d+\/\d+ in \d+\.\d overs/);
  await page.getByRole("button", { name: /^Where has \w+ scored\?$/ }).click();
  await expect(answers).toContainText(/came towards [a-z- ,]+: \d+/);
  await expect(answers.getByRole("article").first()).toBeInViewport({ ratio: 0.95 });
  // The answers are still there after a look at another tab.
  await openTab(page, "Live");
  await openTab(page, "Ask");
  await expect(answers).toContainText(/\d+\/\d+ in \d+\.\d overs/);
});

test("a fan who has predicted on another phone sees that call here", async ({ page, browser }) => {
  await openLive(page);
  await signUp(page, "Isha");
  const session = await page.evaluate(() => localStorage.getItem("krikbuzz.session")!);
  const other = await (await browser.newContext()).newPage();
  await other.addInitScript((value) => localStorage.setItem("krikbuzz.session", value), session);
  await openLive(other);
  await openTab(page, "Predict");
  await openTab(other, "Predict");
  const band = (on: Page, name: string) => on.getByRole("button", { name, exact: true });
  // Once more if an over begins between the two taps.
  await expect(async () => {
    await band(page, "6–10").click({ timeout: 1_000 });
    await band(other, "11+").click({ timeout: 1_000 });
    await expect(other.getByText("You have already predicted this over.")).toBeVisible({ timeout: 1_000 });
    await expect(band(other, "6–10")).toHaveAttribute("aria-pressed", "true", { timeout: 1_000 });
  }).toPass();
  await other.context().close();
});

test("the chat opens at the newest message, however long it is", async ({ page, request }) => {
  const fan = { name: "Dev", email: `dev-${Date.now()}@example.com`, password: "correct-horse" };
  const { token } = await (await request.post("/api/auth/signup", { data: fan })).json();
  // Five long messages are more than a phone can show at once.
  for (const n of [1, 2, 3, 4, 5]) {
    const sent = await request.post("/api/matches/demo/chat", {
      headers: { authorization: `Bearer ${token}` },
      data: { text: `Message ${n}: ${"what a match ".repeat(20)}` },
    });
    expect(sent.status()).toBe(201);
  }
  await openLive(page);
  await openTab(page, "Chat");
  await expect(page.getByText(/^Message 5/)).toBeInViewport();
  await expect(page.getByText(/^Message 1/)).not.toBeInViewport();
  // A refused message makes the form higher, which must not push the newest one below it.
  await signUp(page, "Rude");
  await page.getByRole("textbox", { name: "Message" }).fill("you are an idiot");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
  const line = page.getByRole("list", { name: /Messages and big moments/ }).getByRole("listitem");
  const form = page.locator("form").filter({ has: page.getByRole("textbox", { name: "Message" }) });
  const gap = async () => {
    const [last, box] = [await line.last().boundingBox(), await form.boundingBox()];
    return box!.y - (last!.y + last!.height);
  };
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
});

test("the chat counts new messages and shows the big moments, which play again on the ground", async ({
  page,
  request,
}) => {
  await openLive(page);
  const headers = await adminHeaders(request);
  await request.post("/api/matches/demo/chat", { headers, data: { text: "Here comes a six" } });
  const chat = page.getByRole("tab", { name: "Chat" });
  await expect(chat).toHaveAccessibleName(/\d+ new/);
  await request.post("/api/matches/demo/simulate", { headers, data: { outcome: "6" } });
  await chat.click();
  await expect(chat).toHaveAccessibleName("Chat");

  const box = page.getByRole("textbox", { name: "Message" });
  await box.fill("Did you see that");
  await page
    .getByRole("button", { name: /hits a six .* Show it again/ })
    .last()
    .click();
  await expect(page.getByText(/^Replay, ball/)).toBeVisible();
  await chat.click();
  await expect(box, "the unsent message is lost").toHaveValue("Did you see that");
});

for (const [name, fates] of [
  ["catches up after losing the network, with no ball missing or repeated", []],
  [
    "catches up in the same way when WebSockets need longer to work again than HTTP",
    ["fail", "fail", "fail"],
  ],
] as const) {
  test(name, async ({ page, context }) => {
    await controlSockets(page, []);
    await openLive(page);
    await context.setOffline(true);
    await expect(status(page)).toHaveText("Offline");
    const before = Math.max(...(await seqs(page)));
    await page.waitForTimeout(6_000);
    await nextSockets(page, [...fates]);
    await context.setOffline(false);
    await expect(status(page)).toHaveText("Live", { timeout: 10_000 });
    await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(before + 2);
    const shown = await seqs(page);
    expect(shown).toEqual(shown.map((_, index) => shown[0]! - index));

    // The fan is told what was missed, and the number is the number of balls that were replayed.
    const card = page.getByText(/You missed \d+ balls/);
    await expect(card, "the fan has to scroll to see it").toBeInViewport({ ratio: 1 });
    const missed = Number((await card.innerText()).match(/\d+/)![0]);
    expect(missed).toBeGreaterThanOrEqual(5);
    expect(shown).toContain(before + missed);
    await page.getByRole("button", { name: "Got it" }).click();
    await expect(card).toHaveCount(0);
  });
}

test("tries again when a connection hangs, as it can in a lift or a tunnel", async ({ page }) => {
  await controlSockets(page, ["hang"]);
  await page.goto("/");
  await expect(rows(page).first()).toBeVisible();
  await expect(status(page)).toHaveText("Connecting");
  await expect(status(page)).toHaveText("Live", { timeout: 15_000 });
});

test("goes on over HTTP when a network blocks WebSockets, and back to live after that", async ({
  page,
  request,
}) => {
  await controlSockets(page, Array<Fate>(1000).fill("fail"));
  await page.goto("/");
  await expect(status(page)).toHaveText("Delayed", { timeout: 15_000 });
  const before = Math.max(...(await seqs(page)));
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(before + 2);
  const all = (await seqs(page)).reverse();
  expect(all).toEqual(all.map((_, i) => all[0]! + i));

  // The chat still works too.
  const fan = { name: "Isha", email: `isha-${Date.now()}@example.com`, password: "correct-horse" };
  const { token } = await (await request.post("/api/auth/signup", { data: fan })).json();
  const text = `Can you see this? ${Date.now()}`;
  const headers = { authorization: `Bearer ${token}` };
  await request.post("/api/matches/demo/chat", { headers, data: { text } });
  await openTab(page, "Chat");
  await expect(page.getByText(text)).toBeVisible();

  await nextSockets(page, []);
  await expect(status(page)).toHaveText("Live", { timeout: 10_000 });
  // The fan saw every ball, only a little late, so nothing was missed.
  await openTab(page, "Live");
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByText(/You missed/)).toHaveCount(0);
});

test("a fan holds up a card, and another fan sees it in the stands", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await Promise.all([openLive(page), openLive(other)]);
  await expect(other.getByText(/^[2-9]\d* watching$/)).toBeVisible();
  const cards = other.locator(".raise text", { hasText: "OUT" });
  await expect(cards).toHaveCount(0);
  await page.getByRole("button", { name: "Cards" }).click();
  await page.getByRole("button", { name: "Out", exact: true }).click();
  await expect(cards).toHaveCount(1, { timeout: 2_500 });
  await other.context().close();
});

test("shows the last ball in words without scrolling, in Hindi too, and remembers the choice", async ({
  page,
}) => {
  await openLive(page);
  const caption = page.getByTestId("caption");
  await expect(caption).toHaveText(/^[A-Z]/);
  const [english, hindi] = ["English", "Hindi"].map((name) =>
    page.getByRole("button", { name: `Show commentary in ${name}` }),
  ) as [Locator, Locator];
  // One button, which always offers the other language.
  await expect(english).toHaveCount(0);
  await hindi.click();
  await expect(english).toBeVisible();
  await expect(hindi).toHaveCount(0);
  await expect(rows(page).first().locator('[lang="hi"]')).toHaveText(/[\u0900-\u097F]/);
  await expect(caption).toHaveText(/[\u0900-\u097F]/);
  // The room that common phones have left between the bars of their browsers.
  for (const [width, height] of [
    [375, 553],
    [360, 640],
    [390, 664],
    [412, 785],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(caption, `at ${width} by ${height}`).toBeInViewport({ ratio: 1 });
  }
  await page.reload();
  await expect(rows(page).first().locator('[lang="hi"]')).toBeVisible();
  await english.click();
  await expect(page.locator('article [lang="hi"]')).toHaveCount(0);
});

test("the radio speaks Hindi from the first line, and says so when the device cannot", async ({ page }) => {
  // A stand-in for the browser's voices. As in a real browser, the list is empty at first.
  await page.addInitScript(() => {
    const control = { said: [] as { lang: string; voice?: string; text: string }[], voices: [] as object[] };
    const synthesis = {
      speaking: false,
      onvoiceschanged: () => {},
      getVoices: () => control.voices,
      cancel: () => {},
      speak(speech: { text: string; lang: string; voice?: { name: string }; onend(): void }) {
        control.said.push({ text: speech.text, lang: speech.lang, voice: speech.voice?.name });
        setTimeout(() => speech.onend(), 50);
      },
    };
    class Speech {
      constructor(readonly text: string) {}
    }
    Object.defineProperty(window, "speechSynthesis", { value: synthesis });
    Object.assign(window, { SpeechSynthesisUtterance: Speech, control });
  });
  const listVoices = (voices: object[]) =>
    page.evaluate((list) => {
      Object.assign((window as unknown as { control: object }).control, { voices: list });
      speechSynthesis.onvoiceschanged!(new Event("voiceschanged"));
    }, voices);
  const said = () =>
    page.evaluate(
      () =>
        (window as unknown as { control: { said: { lang: string; voice?: string; text: string }[] } }).control
          .said,
    );

  await openLive(page);
  await page.getByRole("button", { name: "Show commentary in Hindi" }).click();
  await page.getByRole("button", { name: "Listen" }).click();
  expect((await said())[0]).toMatchObject({ lang: "hi-IN", text: expect.stringMatching(/[\u0900-\u097F]/) });

  const rishi = { name: "Rishi", lang: "en-IN", localService: true };
  await listVoices([rishi, { name: "Lekha", lang: "hi-IN", localService: true }]);
  await expect.poll(async () => (await said()).at(-1)).toMatchObject({ lang: "hi-IN", voice: "Lekha" });
  await expect(page.getByText(/No Hindi voice/)).toHaveCount(0);

  await listVoices([rishi]);
  await expect(page.getByText(/No Hindi voice on this device/)).toBeVisible();
  await expect.poll(async () => (await said()).at(-1)!.lang).toBe("en-IN");
  // A change of language is heard at once, without waiting for the next ball.
  await listVoices([]);
  const before = (await said()).length;
  await page.getByRole("button", { name: "Show commentary in English" }).click();
  await expect.poll(async () => (await said()).length).toBeGreaterThan(before);
});

test("shows an older ball again on the ground, then goes back to live", async ({ page }) => {
  await openLive(page);
  await expect.poll(() => rows(page).count(), { timeout: 15_000 }).toBeGreaterThan(3);
  await rows(page)
    .nth(3)
    .getByRole("button", { name: /Show it again/ })
    .click();
  await expect(page.getByText(/^Replay, ball/)).toBeVisible();
  await expect(page.getByText(/^Replay, ball/)).toHaveCount(0);
  await expect(page.getByRole("img", { name: /The ground after ball/ })).toBeVisible();
});

test("opens offline with the last scorecard, and later says what was missed", async ({
  page,
  context,
  request,
}) => {
  await openLive(page);
  await installed(page);
  // Wait for a new ball, so the score has changed since the page was loaded.
  const loaded = Math.max(...(await seqs(page)));
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(loaded);
  await context.setOffline(true);
  await expect(status(page)).toHaveText("Offline");
  const overs = page.getByRole("region", { name: "Scoreboard" }).locator("dd .sr-only");
  const lastSeen = await overs.allTextContents();
  expect(lastSeen.length).toBeGreaterThanOrEqual(2);
  const lastSeq = Math.max(...(await seqs(page)));
  await page.reload();
  await expect(status(page)).toHaveText("Offline");
  await expect(page.getByText(/Saved scorecard from \d+/)).toBeVisible();
  expect(await overs.allTextContents(), "the saved score is older than the last one seen").toEqual(lastSeen);
  await openTab(page, "Scorecard");
  await expect(page.getByRole("heading", { name: /batting/ })).toBeVisible();

  // Back online, the card counts from the last ball that this fan has seen.
  await openTab(page, "Live");
  const newest = async () => (await (await request.get("/api/matches/demo")).json()).match.lastSeq;
  await expect.poll(newest).toBeGreaterThan(lastSeq + 1);
  await context.setOffline(false);
  const card = page.getByText(/^You missed \d+ balls?$/);
  await expect(card).toBeInViewport();
  const missed = Number((await card.innerText()).match(/\d+/)![0]);
  const balls = await seqs(page);
  expect(balls, "the first missed ball is in the list").toContain(lastSeq + 1);
  expect(missed).toBeGreaterThan(1);
  expect(missed).toBeLessThanOrEqual(Math.max(...balls) - lastSeq);
});

test("keeps the reader's place when new balls arrive", async ({ page, request }) => {
  const headers = await adminHeaders(request);
  await openLive(page);
  await expect.poll(() => rows(page).count(), { timeout: 30_000 }).toBe(6);
  await showAllBalls(page);
  // Wait for enough balls to scroll through.
  await expect.poll(() => rows(page).count(), { timeout: 30_000 }).toBeGreaterThan(8);
  const main = page.locator("[data-scroller]");
  await main.evaluate((element) => element.scrollTo({ top: 300 }));
  const newest = Math.max(...(await seqs(page)));
  const target = page.locator(`article[data-seq="${newest - 5}"]`);
  const before = (await target.boundingBox())!.y;
  await expect(page.getByRole("button", { name: /new balls?, back to top/ })).toBeVisible();
  // Commentary can add a line to the newest ball, so allow no more than rounding here.
  expect(Math.abs((await target.boundingBox())!.y - before)).toBeLessThan(2);
  // A ball that lands on the way back to the top must not stop it.
  await page.getByRole("button", { name: /back to top/ }).click();
  await request.post("/api/matches/demo/simulate", { headers, data: { count: 1 } });
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(0);
});

test("shows the admin panel to an admin, and it bowls the chosen ball", async ({ page }) => {
  await openLive(page);
  await openMenu(page);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("button", { name: "I already have an account" }).click();
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel(/Password/).fill("admin-password-1");
  await page.getByRole("dialog").getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByText("Bowl a ball now")).toBeVisible();
  const before = Math.max(...(await seqs(page)));
  await page.getByRole("button", { name: "6", exact: true }).click();
  await expect
    .poll(async () => {
      const labels = await rows(page).evaluateAll((all) =>
        all.map((row) => [Number((row as HTMLElement).dataset.seq), row.textContent ?? ""] as const),
      );
      return labels.some(([seq, text]) => seq > before && text.startsWith("66"));
    })
    .toBe(true);
});

test("answers a question asked by voice", async ({ page }) => {
  // A stand-in for the browser's speech recognition, which needs a microphone and a person.
  await page.addInitScript(() => {
    class HeardAtOnce {
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: "who is the top scorer" }]] });
          this.onend?.();
        }, 100);
      }
      stop() {}
    }
    Object.assign(window, { SpeechRecognition: HeardAtOnce });
  });
  await openLive(page);
  await signUp(page, "Meera");
  await openTab(page, "Ask");
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByRole("region", { name: "Answers" })).toContainText(/is the top scorer with \d+/);
});

test("says so when speech does not work, for example on an iPhone without Dictation", async ({ page }) => {
  await page.addInitScript(() => {
    class NotAllowed {
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          this.onerror?.({ error: "service-not-allowed" });
          this.onend?.();
        }, 100);
      }
      stop() {}
    }
    Object.assign(window, { SpeechRecognition: NotAllowed });
  });
  await openLive(page);
  await signUp(page, "Kabir");
  await openTab(page, "Ask");
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByText("Speech does not work here.")).toBeInViewport();
  // Typing still works.
  await page.getByLabel("Your question").fill("who is the top scorer");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("region", { name: "Answers" })).toContainText(/is the top scorer with \d+/);
});

test("the scorecard draws both innings and every scoring shot", async ({ page }) => {
  await openLive(page);
  await openTab(page, "Scorecard");
  const worm = page.getByRole("img", { name: /^Runs by over/ });
  await worm.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/^After over 1: [A-Z]{3} (\d+\/\d+|–)/)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Wagon wheel/ })).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Runs in each part of the ground" }).getByRole("row"),
  ).toHaveCount(8);
});

test("lists every match with its score, and each match has a page of its own", async ({ page }) => {
  await openLive(page);
  await openMatches(page);
  const list = page.getByRole("navigation", { name: "Matches" });
  await expect(list.getByRole("link")).toHaveCount(5);
  await expect(list.getByRole("link", { name: "Demo match" })).toHaveAttribute("aria-current", "page");
  // The other matches go on too, while this one is on the screen.
  const final = list.getByRole("link", { name: "Replay, T20 World Cup final 2024" });
  await expect(final).toContainText(/IND \d+\/\d+/);
  const before = await final.innerText();
  await expect.poll(() => final.innerText(), { timeout: 12_000 }).not.toBe(before);

  await final.click();
  await expect(page).toHaveURL("/m/ind-sa-2024");
  await openMatches(page);
  await expect(final).toHaveAttribute("aria-current", "page");
  await expect(status(page)).toHaveText("Replay");
  const first = Math.max(...(await seqs(page)));
  await expect.poll(async () => Math.max(...(await seqs(page)))).toBeGreaterThan(first + 2);
  const shown = await seqs(page);
  expect(shown).toEqual(shown.map((_, index) => shown[0]! - index));
  // The list, the scoreboard and the browser's tab never show different scores.
  const scores = await page.evaluate(() => {
    const overs = document.querySelector('[aria-label="Scoreboard"] dl dd .sr-only')!.textContent;
    return [document.querySelector('[aria-current="page"]')!.textContent, document.title, overs] as const;
  });
  expect(scores[0]).toContain(`(${scores[2]})`);
  expect(scores[1]).toContain(`(${scores[2]}) | Krikbuzz Live`);

  // It says what it is and whose data it shows, and it draws no shot that nobody recorded.
  await expect(page.getByText(/Replay of a real match: T20 World Cup final, 29 June 2024/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Cricsheet" })).toHaveAttribute(
    "href",
    "https://cricsheet.org",
  );
  await openTab(page, "Scorecard");
  await expect(page.getByRole("heading", { name: /^(India|South Africa) bowling$/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where the runs went" })).toHaveCount(0);

  await page.goBack();
  await expect(status(page)).toHaveText("Live");
});

test("the result and the final scorecard of a replay stay for a while", async ({ page, request }) => {
  const match = "/api/matches/ind-pak-2022";
  const headers = await adminHeaders(request);
  for (;;) {
    const { state } = (await (await request.get(match)).json()).snapshot;
    if (state.status === "complete") break;
    // The last overs one ball at a time, because one ball too many would start the next round.
    const isNearEnd = state.innings.length === 2 && state.innings[1].legalBalls >= 110;
    const data = { count: isNearEnd ? 1 : 6 };
    expect((await request.post(`${match}/simulate`, { headers, data })).ok()).toBe(true);
  }
  await openLive(page, "/m/ind-pak-2022");
  await openMatches(page);
  const result = "India won by 4 wickets";
  await expect(page.getByRole("navigation", { name: "Matches" })).toContainText(result);
  await expect(page.getByRole("region", { name: "Scoreboard" })).toContainText(
    `${result}. The replay starts again soon.`,
  );
  await openTab(page, "Scorecard");
  await expect(page.getByRole("row", { name: /Virat Kohli not out 82 53 6 4/ })).toBeVisible();
});

test("an address without a match leads to the matches", async ({ page }) => {
  await page.goto("/m/unknown");
  await expect(page.getByRole("heading", { name: "There is no match at this address" })).toBeVisible();
  await expectAccessible(page, "no such match");
  await page.getByRole("link", { name: /India v Pakistan/ }).click();
  await expect(status(page)).toHaveText("Replay");
});

test("saves a scorecard for each match, and opens both without a network", async ({ page, context }) => {
  await openLive(page);
  await installed(page);
  await openLive(page, "/m/ind-nz-2026");
  await context.setOffline(true);
  const batting = page.getByRole("region", { name: "Scoreboard" }).getByRole("heading");
  for (const [path, team] of [
    ["/m/ind-nz-2026", /^(India|New Zealand)$/],
    ["/", /^(Lantern City Lynx|Harbour Herons)$/],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(/Saved scorecard from \d+/)).toBeVisible();
    await expect(batting).toHaveText(team);
  }
});

test("wicket alerts are for one match, and the others keep theirs", async ({ page }) => {
  // A stand-in for the browser's push service. As in a browser, there is one subscription for the whole site.
  await page.addInitScript(() => {
    const subscription = {
      endpoint: "https://push.example.com/1",
      toJSON: () => ({ endpoint: "https://push.example.com/1" }),
      unsubscribe: () => Promise.resolve(localStorage.removeItem("subscribed")),
    };
    PushManager.prototype.getSubscription = () =>
      Promise.resolve(localStorage.getItem("subscribed") ? (subscription as never) : null);
    PushManager.prototype.subscribe = () => {
      localStorage.setItem("subscribed", "yes");
      return Promise.resolve(subscription as never);
    };
    Object.defineProperty(Notification, "permission", { value: "granted" });
    Notification.requestPermission = () => Promise.resolve("granted");
  });
  const sent: string[] = [];
  await page.route("**/api/push/config", (route) => route.fulfill({ json: { publicKey: "key" } }));
  await page.route("**/api/matches/*/push", (route) => {
    sent.push(`${route.request().method()} ${new URL(route.request().url()).pathname.split("/")[3]}`);
    return route.fulfill({ json: { ok: true } });
  });
  const alerts = page.getByRole("button", { name: /^Wicket alerts/ });
  const toggle = async (isOn: boolean) => {
    await alerts.click();
    await expect(alerts).toHaveAttribute("aria-pressed", String(isOn));
  };
  const isSubscribed = () => page.evaluate(() => localStorage.getItem("subscribed") !== null);

  await openLive(page, "/m/ind-sa-2024");
  await openMenu(page);
  await toggle(true);
  await page.goto("/");
  await openMenu(page);
  await expect(alerts).toHaveAttribute("aria-pressed", "false");
  await toggle(true);
  await toggle(false);
  expect(await isSubscribed(), "the other match has lost its alerts").toBe(true);
  await page.goto("/m/ind-sa-2024");
  await openMenu(page);
  await expect(alerts).toHaveAttribute("aria-pressed", "true");
  await toggle(false);
  expect(await isSubscribed()).toBe(false);
  expect(sent).toEqual(["POST ind-sa-2024", "POST demo", "DELETE demo", "DELETE ind-sa-2024"]);
});

test("an iPhone is told to install the app first, because Apple allows alerts only there", async ({
  page,
}) => {
  // What Safari on an iPhone looks like to the app.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "PushManager");
    Object.assign(navigator, { standalone: false });
  });
  await page.route("**/api/push/config", (route) => route.fulfill({ json: { publicKey: "a-key" } }));
  await openLive(page);
  await openMenu(page);
  await page.getByRole("button", { name: "Wicket alerts" }).click();
  const steps = page.getByRole("dialog", { name: "Wicket alerts on an iPhone" });
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expectAccessible(page, "install steps");
  await steps.getByRole("button", { name: "Close" }).click();
  await expect(steps).toBeHidden();
});

test("the proof page passes its own tests", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/proof");
  const verdict = (title: string) =>
    page.locator("section", { has: page.getByRole("heading", { name: title }) }).getByRole("status");

  await page.getByRole("button", { name: "Send 10 predictions at once" }).click();
  await fillSignUp(page, "Prover");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Send 10 predictions at once" }).click();
  await expect(verdict("Tap ten times")).toContainText("Passed. 1 saved, 9 refused.");

  await page.getByRole("button", { name: "The truth" }).click();
  await expect(verdict("Be the AI")).toContainText("Fans may read this.");
  for (const lie of ["A milestone", "A wrong number", "The wrong player", "An injury", "In Hindi"]) {
    await page.getByRole("button", { name: lie }).click();
    await expect(verdict("Be the AI"), lie).toContainText("Refused.");
  }

  await page.getByRole("button", { name: /Cut my connection/ }).click();
  await page.getByRole("button", { name: "Send in 50 fans" }).click();
  await expect(verdict("Fill the ground")).toContainText("Passed. 250 of 250", { timeout: 20_000 });
  // Five or more, because other tests bowl balls of their own meanwhile.
  await expect(verdict("Lose the network")).toContainText(/Passed\. ([5-9]|[1-9]\d+) balls were bowled/, {
    timeout: 20_000,
  });
  await expect(verdict("Lose the network")).toContainText("0 missing, 0 repeated");
  await expectAccessible(page, "proof");
});

test("says why there is nothing to show, without a network and when the server fails", async ({
  page,
  context,
}) => {
  await openLive(page);
  await installed(page);
  await context.setOffline(true);
  await openTab(page, "Ask");
  await expect(page.getByRole("list", { name: "Suggested questions" }).getByRole("button")).toHaveCount(0);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText(/^You are offline, and no scorecard has been saved/)).toBeVisible();
  for (const tab of ["Live", "Predict", "Scorecard"]) {
    await openTab(page, tab);
    await expect(page.getByText(/ will appear here when you are back online/)).toBeVisible();
  }

  await page.route("**/api/**", (route) => route.fulfill({ status: 500, json: {} }));
  await page.routeWebSocket(/\/ws/, (socket) => socket.close());
  await context.setOffline(false);
  for (const tab of ["Live", "Predict", "Scorecard"]) {
    await openTab(page, tab);
    await expect(page.getByText(/^The (match|scorecard|ball-by-ball commentary) could not be/)).toBeVisible();
  }
});

test("a full server is never shown as live", async ({ page }) => {
  const full = JSON.stringify({ type: "error", code: "unavailable", message: "The ground is full." });
  await page.routeWebSocket(/\/ws\?/, (socket) => socket.send(full));
  await page.goto("/");
  await expect(rows(page).first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(status(page)).toHaveText("Connecting");
});

test("the newest ball of a long over is in view at every size", async ({ page, request }) => {
  await openLive(page);
  const headers = await adminHeaders(request);
  const balls = page.getByRole("list", { name: "Balls this over" }).getByRole("listitem");
  // A wide is not one of the six, so an over can have any number of them.
  const data = { count: 6, outcome: "wide" };
  await expect
    .poll(async () => {
      await request.post("/api/matches/demo/simulate", { headers, data });
      return balls.count();
    })
    .toBeGreaterThan(11);
  // Without a network the page keeps this over, although the match goes on.
  await page.context().setOffline(true);
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1024, 768],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    // On a phone it is below the ground.
    await balls.first().scrollIntoViewIfNeeded();
    await expect(balls.first()).toBeInViewport({ ratio: 1 });
    await expect(balls.last()).not.toBeInViewport();
    await expectAccessible(page, `a long over at ${width} by ${height}`);
  }
});

for (const [name, viewport, path] of [
  ["small phone", { width: 320, height: 568 }, "/"],
  ["phone", { width: 360, height: 740 }, "/m/ind-sa-2024"],
  ["phone held sideways", { width: 844, height: 390 }, "/"],
  ["desktop", { width: 1280, height: 800 }, "/m/ind-pak-2022"],
] as const) {
  test(`every tab is accessible and fits on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openLive(page, path);
    await expect(page.getByRole("img", { name: /^The ground after ball/ })).toBeInViewport({ ratio: 0.95 });
    for (const tab of TABS) {
      await openTab(page, tab);
      await page.waitForTimeout(200);
      await expectAccessible(page, tab);
      // Only the tab scrolls. If the page did too, a thumb could drag the whole app off the screen.
      const tooTall = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      expect(tooTall, `the page scrolls on ${tab}`).toBe(0);
    }
    // The tabs work from the keyboard alone.
    await page.getByRole("tab", { name: "Ask" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Live" })).toBeFocused();
    // The longest status has room too, because it shows at the moment it matters.
    await page.routeWebSocket(/\/ws\?/, (socket) => socket.close());
    await page.reload();
    await expect(status(page)).toHaveText("Reconnecting");
    const isCrowded = await page
      .getByRole("banner")
      .evaluate((header) => [header, ...header.children].some((box) => box.scrollWidth > box.clientWidth));
    expect(isCrowded, "words in the header overlap").toBe(false);
  });
}
