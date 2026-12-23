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

Real AI requests used for development checks: about 20 of 20. No more without asking.

- [x] `.env` is ignored by git and was never committed
- [x] Shared AI limits: 12 a minute, 450 a day, 250 reserved for moderation and Ask
- [x] Production image tested with 0.5 GB of memory, a `PORT` from the platform, Postgres and Redis
- [x] Push to GitHub
- [x] `GEMINI_MODEL` set to a Flash-Lite model that the key can use, and `npm run ai:check` run
- [x] Railway project with web, Postgres and Redis in Singapore, and a public domain. The owner did this in the browser, and each push to `main` updates it
- [x] Live link: health, and a ball at least every 3 s. The longest gap over 378 balls was 2.6 s
- [x] Live link: signup, login, predictions, chat, Ask and every error status, with real Gemini requests
- [x] Live link: 50 clients for 60 s. All 1,200 deliveries in order, at most 40 ms after the first client
- [x] Live link: a restart keeps the data and `seq` continues. Checked through several deployments

## Phase 10: Audit against the problem statement, and what makes this different

- [x] Live ground drawn from the stroke and direction stored with each ball, with replay of any ball
- [x] Hindi commentary, match radio, cards in the crowd, win chance, run chart and wagon wheel
- [x] AI check that allows known words instead of forbidding bad ones, tested with 69 invented lines
- [x] `/proof`: anyone can test the four main promises against the live server
- [x] Capacity measured with 1 CPU and 512 MB: 25,000 fans on one server
- [x] Found and fixed by measuring: the starving ball, memory at 40,000 fans, the AI day, the 50-fan test on slow networks, the full disk
- [x] Layouts from 320 px to a big screen, and for phones held sideways
- [x] Picture and text for shared links
- [x] Chat with the wickets and sixes in it, a count of new messages, and a draft that survives a change of tab. It also opens at the newest message now: with a long history it used to open at the oldest
- [x] Ask answers far more, and only the question that was asked. We put 264 questions to it and read every answer. The tests check 165, and compare the numbers with the raw balls
- [x] Suggested questions that fit the moment of the match. Each has an answer without AI at every stage
- [x] Connections that hang are given up after 10 seconds. On networks that block WebSockets the match goes on over HTTP, marked as "Delayed"
- [x] CI workflow. Its steps were run in a Linux container
- [x] Hindi, tested for real and fixed: the switch shows which language is on, the radio finds the Hindi voice from the first line, and every ball has a lively Hindi line without AI too
- [x] The AI budget reaches Hindi now. Small live calls had used all of it on English lines
- [x] The last ball in words above the ground. On common phones the first line of commentary was below the edge of the screen, in both languages, and so was the card about missed balls. The browser tests now use the height that a phone has left inside its browser, and check what is in view, not only what exists
- [ ] AI commentary for all 1,708 different balls in both languages. The live server writes it by itself after the free quota starts again at 13:30 Indian time

## Phase 11: Real matches, and several at the same time

The owner asked: "can we go with any real live matches and can show multiple live matches like cricbuzz".

- [x] A catalogue of matches. Each has its own balls, timer, chat, predictions, leaderboard and alerts
- [x] Three real matches from Cricsheet, played again ball by ball. Their final scorecards equal the published ones
- [x] Names in English and Hindi, Ask for real players, and the scores of all matches in one message
- [x] Web: the list of matches at the top, a page for each match, and the credit for the data. Browser tests cover the list, a wrong address, a saved scorecard and alerts for each match, and accessibility on four screen sizes
- [x] Live link again, with four matches: 50 clients for 60 s got all 1,200 deliveries in order, at most 62 ms after the first client. At the same time 8 fans on each match missed nothing
- [x] The win chance for real matches, tested on 551 internationals and corrected with two numbers from the 508 before them. The average distance to what came true fell from 5.9 to 2.8 points
- [x] Found on the way: "back to top" stopped halfway when a ball landed at that moment. Fixed, with a test that failed 8 times out of 8 before
- [x] Found on the way: the newest ball of a long over was cut off on small screens. A test now bowls an over of 12 balls or more and looks for it
- [ ] Real live scores. This needs a key from a data provider, and only the owner can get one

## Not verified

These need the owner, a device or a login:

- The admin login and the admin panel on the live link. Both are tested locally.
- The new list of functions for Ask with the real model. The 20 requests for development checks were used up before it was written. Questions that the rules recognise do not need the model.
- The first run of the CI workflow, on the Actions tab of GitHub.
- Voice questions with a real microphone, the radio by ear, installing on iOS or Android, and a wicket alert from the live app.
- `.railway/railway.ts` on a real project.
