# Progress

Resume from the first unchecked item. A phase is done only when its checks have been run and pass.

## Phase 1: Foundation

- [x] npm workspaces, strict TypeScript, lint, format, Vitest
- [x] Env validation (fails in production without a strong `JWT_SECRET`)
- [x] Drizzle schema and committed migration; Postgres or PGlite
- [x] `GET /api/health`

## Phase 2: Engine and simulator

- [x] Engine tests, then `applyBall`
- [x] Seeded generator, four scripts, 200-match fold test
- [x] `bowlNextBall` transaction, timer, lease, restart
- [x] Matches and balls routes

## Phase 3: Realtime

- [x] Event bus (memory and Redis)
- [x] Hub with replay, gap fill, ring buffer, ping, backpressure
- [x] Realtime tests
- [x] Load test script

## Phase 4: Auth and predictions

- [x] Signup, login, admin seed, failed-login limit
- [x] Predictions: locking, unique, settlement, void
- [x] Leaderboard and broadcasts
- [x] `POST /simulate`

## Phase 5: AI, chat and ask

- [x] Provider chain, breaker, budget
- [x] Moderation and chat
- [x] Commentary: facts, validation, cache, warm, live queue
- [x] Ask the match
- [x] Innings summary

## Phase 6: Web app

- [x] Scoreboard, Live, Predict, Chat, Scorecard, Ask, auth, admin
- [x] Reconnect, offline, empty, error and rate-limited states
- [x] Looked at in a browser at 360 px and desktop

## Phase 7: Bonus

- [x] PWA with offline scorecard
- [x] Wicket push notifications
- [x] Voice Ask

## Phase 8: Hardening, docs, deployment

- [x] Playwright smoke test
- [x] Dockerfile and Railway config
- [x] README, API, DECISIONS, WALKTHROUGH, DEPLOY
- [x] Clean install: lint, typecheck, tests, build
- [x] 50-client load test on the production build
- [x] Two instances on real Postgres and Redis
- [x] Every requirement in PROMPT.md re-checked
- [x] No secrets committed

## Not verified

- Live AI calls: no API key was available. `npm run ai:check` does this check.
- The Railway deployment, and `.railway/railway.ts` on a real project.
- Voice questions with a real microphone, and installing on iOS or Android.
