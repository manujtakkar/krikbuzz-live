import { defineConfig } from "@playwright/test";

const port = 3222;
const origin = `http://localhost:${port}`;

/** A small smoke test of the production build. Run `npm run build` first. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // GitHub gives a private repository two processors.
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 40_000,
  // The demo match goes on during the tests. Now and then it bowls a six of its own at a bad moment.
  retries: 2,
  use: {
    baseURL: origin,
    // The tour lies over the match at the first visit. Only its own tests want that.
    storageState: {
      cookies: [],
      origins: [{ origin, localStorage: [{ name: "krikbuzz.tour", value: "seen" }] }],
    },
    // Uses the installed Chrome, so there is no browser to download. CI installs its own Chromium.
    channel: process.env.CI ? "chromium" : "chrome",
    // Without a graphics chip, Chrome draws 3D with the processor. That takes so long that the page cannot
    // even connect. So the tests see the flat ground, as a phone without 3D does.
    launchOptions: { args: ["--disable-3d-apis"] },
    // What a small phone has left between the bars of its browser.
    viewport: { width: 360, height: 640 },
  },
  webServer: {
    command: "node apps/server/dist/index.js",
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    env: {
      PORT: String(port),
      NODE_ENV: "production",
      LOG_LEVEL: "warn",
      JWT_SECRET: "end-to-end-test-secret-0123456789abcdef",
      ADMIN_EMAIL: "admin@example.com",
      ADMIN_PASSWORD: "admin-password-1",
      // Empty values win over anything in .env, so this never touches real services.
      DATABASE_URL: "",
      REDIS_URL: "",
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      CRICKET_API_KEY: "",
      STATS_IMPORT: "false",
      DATA_DIR: `test-results/data-${Date.now()}`,
      // Faster than the live match, so tests that wait for an over or for a full list end sooner.
      BALL_INTERVAL_MS: "1000",
      REPLAY_INTERVAL_MS: "1000",
    },
  },
});
