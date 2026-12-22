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

## Phase 9: Setup details from the owner (these override PROMPT.md)

Rules that stay in force:

- Remote `origin` is https://github.com/manujtakkar/krikbuzz-live.git, branch `main`. Push after each phase once its tests pass. The owner does every login.
- Never print, log or commit a key. Automated tests use the fake LLM. At most 20 real AI requests for development checks, and no commentary warming locally.
- The owner creates the Railway project, connects the repository and deploys in the browser. Do not use the Railway CLI, create a project or deploy. Later pushes to `main` should deploy by themselves.
- Railway Trial credit only: never upgrade, add a payment method or buy anything. If the Trial blocks something, stop and report the exact message.
- The owner sets `ADMIN_PASSWORD` for production. `JWT_SECRET` is new for production.

Real AI requests used for development checks: 0 of 20.

- [x] `.env` is ignored by git and was never committed
- [x] Shared AI limits: 12 a minute, 450 a day, 250 reserved for moderation and Ask
- [x] Production image tested with 0.5 GB of memory, a `PORT` from the platform, Postgres and Redis
- [ ] Push to GitHub
- [ ] `GEMINI_MODEL` set to a Flash-Lite model that the key can use, and `npm run ai:check` run
- [ ] Railway project with web, Postgres and Redis in Singapore, and a public domain
- [ ] Live link: health, and a ball at least every 3 s for 2 minutes
- [ ] Live link: one real Gemini request
- [ ] Live link: 50 clients for 60 s
- [ ] Live link: a restart keeps the data and `seq` continues

## Not verified

- Live AI calls: no API key was available. `npm run ai:check` does this check.
- The Railway deployment, and `.railway/railway.ts` on a real project.
- Voice questions with a real microphone, and installing on iOS or Android.
