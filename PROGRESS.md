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
- [x] Found in the first Hindi AI lines: the model read our notes out loud ("Batter's name Miller, ..."). The notes are in English now, the check refuses such lines, and stored ones are written again. Five harmless wordings that were refused are allowed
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
- [x] Real live scores. The owner added the key of a data provider on 24 December

## Phase 12: The last list (from the owner, 23 December 2026)

Work through parts A to D in order without stopping between them. Keep existing work.

Rules:

- Don't change the existing API contract. Balls always come before AI, chat and effects.
- Never print, log or commit secrets. Automated tests use the fake LLM. At most 25 real AI requests today.
- Commit each item separately. Push to `main` only at the end of each part, when lint, typecheck, tests and build all pass. Every push redeploys the live app, so wait for `/api/health`, then recheck the live feed.
- If something needs the owner, note it, carry on with the rest, and list it at the end.
- Report only what was actually run, with real numbers.

Real AI requests used for this list: 21 of 25 (13 for item 4, 5 for item 5, 1 for the live check of item 6, 2 for item 18).

### Part A: Protect the score

- [x] 1. Bowl every 2.2 seconds. On the live link, no gap may exceed 2.8 seconds over 5 minutes.
      Live, 23:28 to 23:33: 136 balls in 300 s, longest gap 2,239 ms at the server and 2,574 ms on arrival. Locally also when the server that bowls is killed: at most 2,508 ms.
- [x] 2. Load 250,000 balls locally. Test `GET balls?since=0` and a WebSocket with `since=0`, 10 clients at once, while 50 others watch live. Return every ball after `since`, stay under 450 MB of memory, and deliver live balls within 1 second. Use chunking, streaming and backpressure if needed.
- [x] 3. Use Groq when Gemini fails or reaches its limit. Test with a fake failure. It must also work with no `GROQ_API_KEY` set.
- [x] 4. Write 40 Ask tests: 20 answerable, 20 to refuse, including invented players, winner predictions, false claims, Hinglish and prompt injection. Run at most 15 against the real AI. Fix every wrong answer.
- [x] 5. Add 30 moderation tests: English and Hinglish abuse, disguised spellings, and cricket phrases like "killer shot" that must be allowed.
- [x] 6. Verify on the live link: signup, login, prediction, duplicate prediction (409), sixth chat message (429), abusive chat (422), a fan calling simulate (403), and reconnect replay with every missed ball once and in order.
      `npm run livecheck` at 23:28: 11 of 11 passed. The reconnect left at ball 31793, missed 5 balls and got 31794 to 31800 once each, in order.
- [x] 7. Run the 50-client load test on the live link for 60 seconds. Every ball must reach every client within 1 second.
      1,350 of 1,350 deliveries, none twice or out of order. The slowest came 524 ms after the first client and 642 ms after the server wrote it.

### Part B: Match effects

Shared rules: one effects manager and one canvas overlay. Live events only, never replayed balls or page load. Under 2 seconds each. Never block taps, scrolling or typing. Small version on Chat, Predict and Ask. Simple highlight with reduced motion, no rapid flashing, hidden from screen readers. One "Match effects" on/off setting. Our own artwork, no heavy libraries.

- [x] 8. Glass break on a six: an optional stored `direction` with 8 zones (straight, long-off, cover, point, third man, fine leg, square leg, long-on), from a separate seeded random stream so results and cached commentary don't change. The ball flies to that side of the screen, cracks spread from the impact, shards fall, "SIX" appears. Older balls use straight.
- [x] 9. Wicket: stumps shatter, slight scoreboard shake, short vibration where supported.
- [x] 10. Live crowd: 4 reactions (fire, shocked, clap, heartbreak) sent over the WebSocket without login, limited to 5 per second per connection. Broadcast combined totals at most once per second as type `reactions` with no `seq`. Share across instances through Redis, don't store them, and skip them for slow connections. Floating emojis capped at 25, plus a crowd noise meter.
- [x] 11. Prediction moment: the card flips to show the runs, bucket and points. Confetti only for 10 points. Animate the fan's leaderboard move and announce the result once.
      Done: the card says "Your call 6–10", turns over and says "9 runs (6–10), +10 points, Rank 13 → 2", in 1.9 s. Big over the ground, small on the line of the over in the scoreboard on Chat, Predict and Ask, and standing still with reduced motion. 60 frames per second on a CPU slowed down 6 times (117 frames, the longest 16.8 ms). Rows of the leaderboard glide, and the fan's own row shows the places it moved.
      Fixed on the way: an earlier result went back to "Waiting" when the next one came, predictions for overs that were never bowled kept waiting until a reload, and long lists hid a fan below place 20.
- [x] 12. Rerun the 50-client test locally with every client sending reactions.
      `npm run loadtest -- --clients 50 --seconds 60 --reactions 5` against the production image with 1 CPU, 512 MB, Postgres and Redis: 28 balls, 1,350 of 1,350 deliveries, none missing, repeated or out of order. Slowest ball 4 ms after the first client and 10 ms after the server wrote it. 14,500 reactions sent, 14,500 counted, at most 61 messages to each client in 60 s. 4% of the CPU, 82 MB.
      Also with 3,000 clients (15,000 reactions a second, 14 s): 20,864 deliveries, none missing, slowest 60 ms, about a third of the CPU, 112 MB.

### Part C: Bonuses and evidence

- [x] 13. Check everything possible of the installable app with offline scorecard, wicket notifications and voice Ask on the live link. Fix problems, then list the exact phone steps for the owner.
      Live link, Chrome, 24 December: no installability errors and Chrome offers to install it. Offline after a reload: "Offline", "Saved scorecard from 0:21", the same score and scorecard, and three other pages open too. A real alert ("Wicket! …") arrived 261 ms after the server wrote the ball. Three spoken questions were answered and read aloud within 0.5 s, and "Who will win?" was refused, with a stand-in for the microphone.
      Fixed: iPhones had no "Alerts" button outside the installed app, and now it shows how to install it. Without Dictation, the app said "not heard clearly", and now it says that speech does not work there. The phone steps are in [WALKTHROUGH.md](docs/WALKTHROUGH.md#check-it-on-your-phones).
- [x] 14. Add GitHub Actions for lint, typecheck, tests and build, with a README badge.
      [ci.yml](.github/workflows/ci.yml) runs on every push. All its steps passed in a Linux container with 2 CPUs, like a runner on GitHub, on 24 December: lint 7 s, typecheck 6 s, 914 tests in 98 s, 785 server tests on real Postgres and Redis in 68 s, build, 40 browser tests in 67 s. The result on GitHub itself can only be seen by the owner, because the repository is private.
- [x] 15. Update the README with the live link, screenshots, architecture, latest load test results, and a checklist linking every requirement (M1-M7, G1, G2, bonuses) to its code.
      The main picture is a real six on the live link. Three moving pictures show the effects, recorded from the app. Found while taking them: a fan who had predicted on another phone was told "already predicted", but not which band. Fixed, with a browser test.
- [x] 16. Update docs/API.md, DECISIONS.md and WALKTHROUGH.md. Include a 2-minute demo script using two phones and simple answers on reconnect replay, stopping invented stats, and what breaks at 100,000 fans.
      The demo was played by the clock with two phone-sized browsers on the local production build: every step worked, and the last one was done at 1:37. A script compared 20 samples in API.md with the answers of the server: all match.
      Fixed on the way: after the app was opened offline, no card said what was missed. The same build also works over plain Wi-Fi without internet (match, login, predictions, Ask).

### Part D: Final check

- [x] 17. Test every screen at 360 px and desktop: loading, empty, error, offline, keyboard use and contrast. Fix what looks wrong.
      About 34 views at 360×640 and again at 1440×900, each checked with axe, for sideways overflow, small targets and page errors, and looked at. Focus was visible and in view at each of 26 Tab presses. No contrast fault.
      Fixed: tabs said "Loading…" for ever when offline or when the server failed, and now say why; a refused chat message pushed the newest one under the form; the tab bar was outside every landmark; the names of the "4" and "6" cards did not contain their text; suggested questions stayed on screen offline though nobody could use them.
- [x] 18. Do a clean install, run everything, then repeat items 6 and 7 on the live link after the last deployment.
      24 December, a new clone with `npm ci`: lint, typecheck, build, 920 tests (with real Postgres and Redis) and 42 browser tests passed. 50 clients on the local production build: 1,350 of 1,350 deliveries, 12 ms at most.
      Live after that deployment: live check 11 of 11, with 7 of 7 balls after a reconnect. 50 clients for 60 seconds: 1,350 of 1,350 deliveries, none missing, repeated or out of order. The slowest came 108 ms after the first client and 237 ms after the server wrote it. Longest time between two balls: 2,307 ms.
      The commit with these lines is deployed again, so both live checks are repeated after it, and the report to the owner has those numbers.
- [x] 19. Compare the code with every line of PROMPT.md and fix any gaps. Confirm no secret was ever committed.
      Every endpoint and error code answered as written on the local production build. Gaps found: `DATA_DIR` was missing from `.env.example`, and the shorter demo was not in DECISIONS.md. Both fixed.
      Every version of every file in the git history was searched for the secret values in `.env` and for nine patterns of keys, tokens and passwords: nothing but the example addresses in `.env.example` and the CI file.

Finish with: a results table with real numbers, anything incomplete or unverified, and a list of what the owner must do.

## Phase 13: New look, stadium and players

Asked for by the owner on 24 December: a unique modern cricket look, a bat as the pointer, more widgets, scores of real matches, leagues and player stats.

- [x] A 3D stadium with sunset, floodlights, crowd, big screen and four cameras. A flat ground where 3D does not run.
- [x] A new theme on every page, with new icons and a new link preview.
- [x] A bat as the mouse pointer, which swings on a click.
- [x] Players tab: season leaders, league table, and cards that turn over.
- [x] Scores of real matches by league.
- [x] The owner added `CRICKET_API_KEY`, and the list was checked with 25 real matches on 24 December. Found there and fixed: the provider sometimes names one side for both innings.
- [x] The score folds over on plates, as on an old scoreboard, also on the big screen in the stadium.
- [ ] The stadium is tried on a real phone.

## Phase 14: Real cricket

Asked for by the owner on 24 December: real scores, leagues, player statistics, rankings and team pages.

- [x] Matches, results, fixtures, scorecards and points tables from CricketData, within its daily limit.
- [x] Players, teams, search, comparison, leaders and form rankings from Cricsheet.
- [x] A bowler camera and an automatic camera in the stadium.
- [x] Ask answers questions about this data.

## Phase 15: Watching

Asked for by the owner on 25 December: a cleaner page, a full screen sideways in 3D and "9D", and live video.

- [x] A menu, fewer boxes over the ground, and a calmer list of balls.
- [x] Full screen with six cameras, 9D and VR. The turning of the phone is tested with simulated sensor values.
- [x] An official YouTube stream on the page of a real match, and links to the services with the rights.
- [x] Commentary that reads like a report is refused.
- [ ] 9D and VR on a real phone, and a real stream added by the owner.
- [x] A simpler first page: one match, one line of commentary, and the last six balls. Other matches, the camera and logging in are one tap away.
- [x] The line above the ground changes once for each ball, after the bat has met it.
- [x] A stadium that looks real: jointed players with cricket poses, shadows, worn pitch, seats, roof and a natural sky.
- [ ] Its speed on a real phone.
- [x] The radio makes short calls for small balls, so that it keeps up with the match.

## Phase 16: The judges play

Asked for by the owner on 25 December: things that make a judge take part.

- [x] "What if?": change a ball of a real final or of the live match, count ten thousand endings, and play one in 3D.
- [x] A win chance graph that chooses the ball.
- [x] Rooms: join with a QR code and a name, predict, and a ranking for the projector.
- [x] Highlights in slow motion, and a card to share.
- [x] A new demo script.
- [ ] A room with real phones, the sound of the highlights, and sharing the card from a phone.

## Phase 17: As good as television

- [x] A camera that follows the ball, in 3D and on the flat ground.
- [x] The score, the caption and the effects wait for the ball.
- [x] A new logo, icons and share picture.
- [x] What if, Highlights and Play with friends are one tap from the first page.
- [ ] The speed of the new camera on a real phone.

## Phase 18: No login, and players that fans know

- [x] Predict, chat and ask without a login. Sign-up, login and roles are at `/account`.
- [x] The demo match is India v Australia, with the squads of late 2026, and says that it is simulated.
- [x] The match in progress ends with the old teams, and stored balls keep their names.

## Not verified

These need the owner, a device or a login:

- The admin login and the admin panel on the live link. Both are tested locally.
- The first run of the CI workflow, on the Actions tab of GitHub.
- Voice questions with a real microphone, the radio by ear, installing on iOS or Android, and a wicket alert from the live app.
- `.railway/railway.ts` on a real project.
