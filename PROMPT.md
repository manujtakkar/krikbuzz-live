# Build Krikbuzz Live, start to finish

You are the lead engineer. Build, test, document and prepare for deployment a complete hackathon project in this folder: **Krikbuzz Live**, a realtime, mobile-first cricket match centre with AI.

## How to work

- Work through every phase below without stopping for approval. Where this file is silent, choose the simplest option that meets the contract and log it in `docs/DECISIONS.md`.
- Stop and ask only if something is impossible without me. A missing API key is NOT a reason to stop: every feature must have a working fallback.
- Keep `PROGRESS.md` with a checkbox per phase item. Update it as you go. If the session is interrupted, read it first and resume from the first unchecked item.
- A phase is done only when its checks have been run and pass. Never claim something works that you did not run. Never weaken, skip or delete a test to make it pass.
- Commit at the end of each phase, and at sensible points inside it, with clear conventional commit messages. Do not backdate or fake commits. Push only if a git remote already exists.
- Never commit secrets. Keep `.env` in `.gitignore` and maintain `.env.example`.
- Docker may not be installed on this machine. Local development and tests must work without it.
- Check that each package you install is a current stable version, and read its docs if its API is unfamiliar.
- Prefer small, readable code. I must be able to explain every part in a live walkthrough.

## Scoring (100 points + 30 bonus)

| Area | Points |
|---|---|
| Auth and roles: secure auth, roles enforced on the server | 10 |
| Live feed and data model: sequenced balls, replay, correct scorecard | 12 |
| Realtime: 50 clients on the live link, every ball to every client within 1 s, reconnect replay | 20 |
| Predictions and leaderboard: locking, scoring, no double predictions | 15 |
| Fan chat: realtime, rate limit, AI moderation | 10 |
| AI: grounded commentary and answers, guardrails | 18 |
| Engineering: contract tests, unit tests, docs, commits, UX | 15 |
| Bonus: any bonus feature, working live | +30 |

## Required contract (automated tests use it; paths, field names and types are exact)

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{email,password,name}` and `POST /api/auth/login` `{email,password}` → `{ "token": "...", "user": {...} }`. Bearer token auth.
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`, every ball after `seq`
- WebSocket at `/ws?matchId=<id>&since=<seq>`. Every ball is a JSON message with `"type": "ball"` and an increasing integer `"seq"`.
- `POST /api/matches/:id/predictions` `{innings, over, bucket}`, bucket is `"0-5"`, `"6-10"` or `"11+"`
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{text}`
- `POST /api/matches/:id/ask` `{question}` → `{ "answer": "..." }`
- `POST /api/matches/:id/simulate`, admin only
- A demo match with id `demo` is always live, with at least one ball every 3 seconds, looping forever.

You may add fields and endpoints. Never rename or remove the ones above.

Status codes: 201 for signup, predictions and chat; 200 for login, ask and simulate; 400 invalid input; 401 no or bad token; 403 wrong role; 404 unknown match; 409 duplicate email, duplicate prediction or locked over; 422 chat blocked by moderation; 429 rate limited, with `Retry-After`. Error body: `{ "error": { "code": "...", "message": "..." } }`.

Public without a token: health, matches, balls, leaderboard and the WebSocket. Token required: predictions, chat posting, ask, simulate.

## Stack

- TypeScript strict, npm workspaces: `packages/shared`, `apps/server`, `apps/web`
- Server: Node LTS, Fastify, Zod, and the plain `ws` library. **Do not use Socket.IO**: the tests connect with a plain WebSocket.
- Database: Postgres with Drizzle and committed SQL migrations. If `DATABASE_URL` is unset, use PGlite, persisted under `.data/` in development and in memory for tests, with the same schema and queries.
- Redis is optional through `REDIS_URL`. If unset, use in-memory implementations of the same interfaces (event bus, rate limiter, lease).
- Web: React, Vite, Tailwind, `vite-plugin-pwa`
- Tests: Vitest, plus Playwright for a small smoke test
- Production: one Node process serves API, WebSocket and the built frontend from the same origin

## Design rules

### 1. Cricket engine (`packages/shared`, pure functions, no I/O)
- `applyBall(state, ball) → state` is the single source of truth. The scorecard is a fold over balls.
- Handle runs, fours, sixes, wides, no-balls (with a free hit), byes, leg-byes, and wickets: bowled, caught, lbw, stumped, run out.
- Wides and no-balls do not count as legal balls. Overs display as `12.3`. Run rate = runs ÷ (legal balls ÷ 6), and is 0 when there are no legal balls.
- Correct strike rotation, including at the end of an over. Byes and leg-byes are not charged to the bowler. Run outs are not credited to the bowler.
- A bowler cannot bowl consecutive overs and has at most 4. An innings ends at 20 overs, 10 wickets, or when the target is passed.
- Use two invented teams with 11 invented players each. No real players, teams or logos.

### 2. Simulator
- Four scripted T20 matches generated from fixed seeds, played in a loop. Determinism lets commentary be cached.
- Each playthrough of the match is a **round**. `seq` is contiguous and **never resets**, not between innings, rounds or restarts. Every ball carries `round`, `innings`, `over`, `ballInOver`.
- `over` is 1-based everywhere in the API. Document this.
- Bowl every 2.5 s. Keep innings and match changes within the 3 s limit too: no pauses.
- `bowlNextBall(matchId, override?)` runs in one transaction: lock the match row with `SELECT ... FOR UPDATE`, read state, compute the ball, insert with `seq = last_seq + 1`, update the state snapshot, settle predictions, commit, and only then publish. This makes it safe from any instance.
- Only the instance holding a renewable Redis lease runs the timer; another takes over within a few seconds if it dies. Without Redis, assume one instance.
- On restart, resume from database state. Log errors and keep bowling: one failure must never stop the loop.
- `POST /simulate` (admin): optional body `{count?: 1-6, outcome?: ...}`. An empty body bowls one ball immediately. Returns `{ "balls": [...] }`.

### 3. Realtime hub
- Reconnect algorithm, per socket:
  1. Register the socket and start buffering live balls.
  2. Read every ball after `since` from the ring buffer or Postgres, and send in order, in chunks.
  3. Flush the buffer, skipping any `seq` already sent.
  4. Switch to live.
- Track `lastSentSeq` per socket. If the next ball is not `lastSentSeq + 1`, fill the gap from the database before sending it. This covers lost or reordered pub/sub messages.
- No `since`: send live balls only. `since=0`: send every stored ball. Handle an invalid `since` or unknown match cleanly.
- Keep a ring buffer of the last 1000 balls per match so mass reconnects do not hit the database.
- Serialise each ball once, then send the same string to all sockets. Disable per-message deflate.
- Ping every 25 s and drop dead sockets. Drop a socket whose `bufferedAmount` exceeds 1 MB: it will reconnect with `since`.
- Other message types: `state`, `commentary` (`ballSeq`, `text`), `chat`, `leaderboard`, `prediction_result`, `innings_summary`. Only balls have `seq`. A new socket gets a `state` message first.
- Include `ts` on every ball for latency measurement.
- With Redis, every instance publishes to and subscribes to one channel per match.

### 4. Auth
- Hash passwords with argon2id, using a package with prebuilt binaries. JWT with expiry; fail startup in production if `JWT_SECRET` is missing or short.
- Signup always creates a `fan` and ignores any `role` in the body. Read the role from the database for admin routes.
- Create the admin at startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Login gives the same error for a wrong email and a wrong password. Limit failed logins per email and IP. Keep general signup limits generous, because the judges may create 50+ users from one IP.
- Never return or log password hashes or tokens.

### 5. Predictions
- Fans can predict any over that has not started in the current innings or the next innings of the current round. The UI offers only the next over.
- The over locks when its first ball, legal or not, is committed. The insert transaction takes a shared lock on the match row before checking, so a prediction cannot slip in during the first ball.
- Unique constraint on `(user_id, match_id, round, innings, over)`. Without `round`, looping would block fans from predicting again.
- Total runs in the over, including extras, decide the bucket. Exact bucket: 10 points. Adjacent bucket on either side: 3. Otherwise 0.
- If an innings ends mid-over, settle on the runs scored. Void predictions for overs that are never bowled.
- Settle exactly once, inside the ball transaction. Broadcast the leaderboard after each settlement.
- Leaderboard: total points, then correct predictions, then earliest to reach the score. Return `{ "leaderboard": [{ rank, userId, name, points, correct }] }`.

### 6. Chat
- Order of checks: auth → validate (1-300 characters after trimming) → rate limit → moderation → store → broadcast.
- Sliding window of 5 messages per 10 s per user, atomic in Redis. The sixth gets 429.
- Moderation layer 1: a local filter for English and Hinglish abuse that normalises case, spacing, repeated letters and common character swaps. Avoid false positives on cricket words.
- Moderation layer 2: an LLM returning strict JSON `{allowed, reason}`, with a 2.5 s timeout. If it is unavailable, use the local result and log it.
- Treat the message as untrusted data in the prompt. Instructions inside it must not change the verdict.
- Blocked messages return 422, and are never stored in chat or broadcast. Render text safely: no raw HTML.

### 7. AI layer
- One `LLM` interface with a provider chain: Gemini, then Groq, then none. Keys and model names come from env. If a key is present, query that provider's model list to pick a valid, current, fast, low-cost default rather than trusting your memory.
- Timeouts, one retry, a circuit breaker on 429/5xx, and a daily request budget from env. Free tiers can be very small, and one call per ball would be about 34,000 calls a day, so caching and batching are required.
- **Commentary:**
  - The ball is always broadcast first. Commentary follows in its own message and is saved on the ball row, so replays include it.
  - Build a small facts object from the ball only. Cache by a hash of those facts.
  - Warm the cache in the background and through `npm run commentary:warm`: 20 balls per call, for all four scripts. Balls not in the cache go to a small, bounded live queue.
  - Validate each line: every number and player name must be in the facts. Otherwise retry once, then use a varied template line.
  - Store `commentarySource` as `ai` or `template`. Never label a template as AI.
- **Ask the match:**
  - The LLM only chooses one function and its arguments from a fixed list. It never sees a request to produce numbers and never writes SQL.
  - Functions: current score, run rate, required runs and rate, top scorer, top wicket taker, batter stats, bowler stats, extras, fours and sixes, last N balls, one over's summary, last wicket, innings comparison.
  - The server validates arguments, runs the query, and builds the sentence from the result.
  - If nothing fits, refuse plainly and say what can be asked. Refuse winner predictions, other matches, real-world players and off-topic requests.
  - A keyword router handles common questions first, and all of them when no LLM is available.
  - Return `{ answer, grounded, source }`, where `source` names the function used. Limit to 10 questions per minute per user.
- **Innings summary (G2):** when an innings ends, compute the facts in code, then ask the LLM for a short summary with exactly 3 highlights. Use the same number and name validation, cache and template fallback. Store and broadcast it.

### 8. Web app
- Mobile-first at 360 px, and good on desktop. Give it its own visual identity: a night-match feel with strong contrast and large, tabular score digits. Avoid generic template styling, and do not copy any real cricket site's branding.
- Sticky scoreboard: score, overs, run rate, target, batters, bowler, this over's balls, and connection status.
- Tabs: Live (ball feed with commentary), Predict (next over, lock state, history, leaderboard), Chat, Scorecard, Ask.
- Fans can watch without an account. Ask them to log in only when they predict, chat or ask.
- Load state and the last 30 balls over REST, then open the socket with that `seq`. Do not load the full history. Reconnect with exponential backoff and jitter, sending the last `seq`, and show "Catching up".
- Virtualise or cap long lists. Do not move the reader's scroll position when new balls arrive.
- Loading, empty, error, offline and rate-limited states everywhere they apply.
- Accessibility: semantic HTML, labels, visible focus, full keyboard use, AA contrast, reduced-motion support, and one polite live region that announces wickets and over ends, not every ball.
- A simple admin panel to trigger balls, visible only to admins and enforced on the server.

### 9. Bonus (build all three after the core passes)
- **PWA:** installable, with the last scorecard available offline and labelled with its time.
- **Wicket push notifications:** Web Push with VAPID keys from env, opt-in only after a tap, a single notification tag so alerts replace each other, and removal of expired subscriptions. Never delay the ball path.
- **Voice Ask:** browser speech recognition and optional spoken answers, hidden where unsupported.

## Phases

1. **Foundation:** workspaces, lint, format, tests, env validation, schema, migrations, health route.
2. **Engine and simulator:** engine tests first, then simulator, matches and balls routes.
3. **Realtime:** hub, replay, Redis bus, then the load test script.
4. **Auth and predictions:** roles, locking, settlement, leaderboard, simulate.
5. **AI, chat and ask:** provider chain, moderation, commentary, ask, innings summary.
6. **Web app:** every screen and state. Look at it in a browser at 360 px and desktop widths if you can, and fix what looks wrong.
7. **Bonus features.**
8. **Hardening, docs and deployment files.**

## Tests that must exist and pass

- **Engine:** every extra and wicket type, strike rotation, overs and run rate, all out, successful chase, and folding all balls equals the stored snapshot over at least 200 seeded matches.
- **Contract:** every endpoint, over real HTTP and WebSocket, including all error codes above.
- **Realtime:** disconnect, miss balls, reconnect, and receive each missed ball once, in order, before live ones. Repeat while balls are being bowled during the replay. Also simulate a dropped bus message.
- **Predictions:** concurrent duplicates give exactly one success; a prediction racing the first ball never lands late; all scoring cases; the same over in a new round works.
- **Chat:** sixth message gets 429; abuse gets 422 and reaches no other client; prompt injection does not pass moderation.
- **AI:** a fake LLM that invents a number or name is rejected; a slow or failing LLM never delays a ball; unanswerable questions are refused; answers match the database.
- **Auth:** a fan gets 403 on simulate; `role: "admin"` at signup still creates a fan.
- `npm run loadtest -- --url <base> --clients 50 --seconds 60`: reports missing, duplicate and out-of-order balls and p50/p95/max latency. Exit non-zero if any ball is lost or the slowest exceeds 1 s. Measure latency against the first client to receive the ball as well as `ts`, since clocks can differ between machines.
- If Redis is available, run two instances and prove that a ball bowled on one reaches clients on the other. If it is not, say this was not verified.

Tests must not call real AI services. If keys are present, run one separate live AI check and report the result.

## Docs

- `README.md`: what it is, architecture diagram in Mermaid, setup, env table, test commands, deployment, known limits.
- `docs/API.md`: every endpoint and WebSocket message, with examples.
- `docs/DECISIONS.md`: choices and trade-offs, including that demo commentary is AI-generated in batches from ball data and cached.
- `docs/WALKTHROUGH.md`, for me to study. Explain in plain English, pointing to the exact files and functions, with a 3-minute demo script:
  - how a reconnecting fan gets missed balls
  - how the AI is stopped from inventing stats
  - what breaks first at 100,000 fans, and the plan for it
  - how prediction locking and double-prediction prevention work
  - ten likely judge questions with short answers

## Deployment

- Target: Railway, with Postgres and Redis, always on. Add a multi-stage `Dockerfile` and Railway config. Run migrations on start, use the platform's `PORT`, and shut down cleanly.
- Write `docs/DEPLOY.md` with exact steps for someone new to Railway, including generating secrets, choosing the region nearest to India, and checking the live link.
- Do not create paid resources or deploy by yourself. Finish everything else, then ask me whether to deploy.

## Before you finish

1. From a clean install, run lint, typecheck, all tests and the production build.
2. Start the production build and run the 50-client load test against it.
3. Re-read this file and check each requirement against the code. Fix any gaps.
4. Confirm that no secrets are committed.

Then give me a short report: what works, test and load test results with real numbers, anything not verified or incomplete, and the exact steps I must do myself. Finally, ask whether to deploy.

Start now with Phase 1.
