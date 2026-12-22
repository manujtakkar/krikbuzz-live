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

- [ ] Event bus (memory and Redis)
- [ ] Hub with replay, gap fill, ring buffer, ping, backpressure
- [ ] Realtime tests
- [ ] Load test script

## Phase 4: Auth and predictions

- [ ] Signup, login, admin seed, failed-login limit
- [ ] Predictions: locking, unique, settlement, void
- [ ] Leaderboard and broadcasts
- [ ] `POST /simulate`

## Phase 5: AI, chat and ask

- [ ] Provider chain, breaker, budget
- [ ] Moderation and chat
- [ ] Commentary: facts, validation, cache, warm, live queue
- [ ] Ask the match
- [ ] Innings summary

## Phase 6: Web app

- [ ] Scoreboard, Live, Predict, Chat, Scorecard, Ask, auth, admin
- [ ] Reconnect, offline, empty, error and rate-limited states
- [ ] Looked at in a browser at 360 px and desktop

## Phase 7: Bonus

- [ ] PWA with offline scorecard
- [ ] Wicket push notifications
- [ ] Voice Ask

## Phase 8: Hardening, docs, deployment

- [ ] Playwright smoke test
- [ ] Dockerfile and Railway config
- [ ] README, API, DECISIONS, WALKTHROUGH, DEPLOY
- [ ] Clean install: lint, typecheck, tests, build
- [ ] 50-client load test on the production build
- [ ] Two instances on real Postgres and Redis
- [ ] Every requirement in PROMPT.md re-checked
- [ ] No secrets committed
