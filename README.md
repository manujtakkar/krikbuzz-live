# Krikbuzz Live

[![CI](https://github.com/manujtakkar/krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/manujtakkar/krikbuzz-live/actions/workflows/ci.yml)

A live cricket match centre in a 3D stadium, for the phone and the big screen. Every ball reaches every fan within a second, a fan who loses the network misses nothing, and the AI cannot make up a fact.

**[Watch the match](https://krikbuzz-live-production-ffdae962.up.railway.app)** or **[test our claims yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof)**. Nobody has to log in for anything.

![A six in the stadium at sunset: the ball has left its line in the air and broken the glass of the screen, over the crowd, the scoreboard and the commentary](docs/images/live.jpg)

## Try this first

At the first visit five slides show what is here, and then a list of all features. You can skip them, and open them again in the menu or with [this link](https://krikbuzz-live-production-ffdae962.up.railway.app/?tour).

1. **Change history.** Open [What if?](https://krikbuzz-live-production-ffdae962.up.railway.app/what-if) at the most famous catch of the 2024 final, and turn it into a six. Your device plays the rest ten thousand times, shows what is left of India's chance, and plays one ending in 3D.
2. **Play against the people next to you.** Open a [room](https://krikbuzz-live-production-ffdae962.up.railway.app/room) on a big screen. Everybody scans the code, types a name and predicts the next over.
3. **Open the match on a phone and wait for a six.** India and Australia play for ever in a simulation, one ball every 2.5 seconds. A six comes about every 45 seconds, flies out of the ground and breaks the glass of your screen. Then tap 🔥 with everyone else.
4. **Change the camera,** from TV to Batter or Drone, and drag the stadium to look around. The sun goes down as the match goes on. With a mouse, your pointer is a bat.
5. **Open Players.** The leaders of the simulated matches, a table, and a card for each player that turns over. All of it is counted from the stored balls.
6. **Go to another match** in the list at the top, such as the [T20 World Cup final of 2024](https://krikbuzz-live-production-ffdae962.up.railway.app/m/ind-sa-2024). Three real matches are played again there, ball by ball.
7. **Turn on flight mode for ten seconds,** then turn it off. A card says what you missed, and every ball is in the list.
8. **Press हिन्दी, then Listen.** The line above the ground changes at once. The commentary comes in two languages, and as radio with the sound of the crowd.
9. **Open [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof).** Send in 50 fans, cut your connection, or try to get a lie past the AI check. The buttons run against the live server.
10. **Predict, chat and ask without a login.** The first tap makes you a fan with a name that you can change. Ask "Which over had the most runs?", then "Who will win?". The second one is refused, because the answer is not in the data.

![Four phone screens: the live match, What if on the final of 2024, its highlights, and a room for friends](docs/images/phones.jpg)

## Match effects

<img src="docs/images/camera.webp" width="70%" alt="The camera follows a six into the stands, a four to the rope, and a catch in the deep">

- **The camera follows the ball,** as on television: close on the pitch, out with the shot, and back before the next ball.
- **The batter and the bowler wear their names** until the ball is hit. Then the names get out of the way.
- **The score waits for the ball.** The board turns when the ball has got somewhere, and never later than a second after it was bowled.
- **A six breaks the glass on the side where it was hit.** The server stores the direction with the ball, so every fan sees the same six.
- **A wicket shatters the stumps,** shakes the scoreboard a little, and phones that can do so vibrate.
- **A prediction is a card that turns over,** with the runs, the points and the new rank. Only an exact one gets confetti.
- **The crowd is live.** Reactions from all phones are added up once a second and fill a noise meter.

All of it is drawn on one canvas by our own code, in under 2 seconds. It never blocks a tap, and it never plays for balls that a fan missed. One switch turns it off, and with reduced motion only a quiet highlight is left.

## What is different here

- **You watch the match in a stadium.** The ground, the stands and a crowd in the colours of both teams are built in 3D by our own code, with three.js. The picture is loaded after the score, so nobody waits for it. A device that cannot draw it smoothly gets a flat ground with the same data.
- **The ground shows the data.** The server stores a stroke and a direction with each ball. The flight of the ball, the fielder who gets it, the wagon wheel and the commentary all follow from that.
- **Real matches, and several at once.** Three real matches run beside the demo match. Each has its own ground, chat, predictions, alerts and commentary, and all scores are in the list at the top. Tests compare the final scorecards with the published ones: every batter, every bowler and the result. The public record does not say where the balls went, so the path that you see there is our drawing, and the page says so.
- **You do not have to believe us.** The page [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof) runs our four hardest promises from your own device and shows the server's live numbers.
- **The AI may only use words that we know to be true or harmless.** Most filters look for bad words. We attacked ours with 69 invented lines and 46 got through, so we turned it around. Now none do.
- **Ask counts, it does not guess.** "Which over had the most runs?", "Where has Zaveri scored?" and "How many dot balls in the powerplay?" are counted on the stored balls while you wait. A model may choose what to count, but it never sees or writes a number.
- **The crowd is real.** When a fan holds up a card, it goes up in the stands on everyone's screen. Wickets and sixes appear between the chat messages, and a tap shows them again on the ground.
- **The win chance is calculated, not guessed.** Over 4,000 simulated matches, sides that it gave 75% won 76% of the time. For real matches we tested it on 551 internationals. It was too sure of itself, so we [corrected it](docs/DECISIONS.md#win-chance).
- **It keeps going when things break.** Without Redis, without AI, with a server gone or on a network that blocks WebSockets, the next ball still comes.

## What we measured

| On the live link                                    | Result                                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 50 clients for 60 seconds                           | All 1,350 deliveries, in order. The slowest came 108 ms after the first client and 237 ms after the write |
| At the earlier pace of 2.2 s, watched for 5 minutes | 136 balls, and never more than 2.6 seconds between two                                                    |
| Back after 8 seconds without network                | All missed balls in order, 31 ms after the connection opened                                              |
| The rules, as a new fan meets them                  | 11 of 11 passed: signup, login, prediction, a second one, chat limits, abuse, `simulate`, reconnect       |

| On one server with 1 CPU and 512 MB, like the live one   | Result                                                                        |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 25,000 fans at once                                      | The last one had each ball after 223 ms                                       |
| 3,000 fans send 15,000 reactions a second                | All 20,864 deliveries in order, 60 ms at most, with a third of the CPU        |
| 50 clients start at `since=0`, with 168,000 balls stored | All 50 were live within 0.8 s, in order, with no ball missing or repeated     |
| 3,000 fans predict at the same time                      | 1,100 predictions a second, and never more than 2.6 seconds between two balls |
| Redis is frozen for 9 seconds                            | The match goes on, with 2.5 seconds between two balls at most and none lost   |
| The server that runs the match is killed                 | A second one bowls the next ball, with 2.5 seconds between two balls at most  |

[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) says how, and what would break first with 100,000 fans.

## Every requirement, with its code and its tests

|       | Requirement, and how to see it                                                                                                                                                                                                       | Code                                                                                                                                                                                                                                                  | Tests                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1    | **Accounts, with roles checked on the server.** Sign up at [`/account`](https://krikbuzz-live-production-ffdae962.up.railway.app/account). `simulate` answers 403 to a fan                                                           | [auth](apps/server/src/services/auth.ts), [guards](apps/server/src/http.ts), [routes](apps/server/src/routes/auth.ts)                                                                                                                                 | [auth](apps/server/test/auth.test.ts)                                                                                                                  |
| M2    | **Every ball stored with a number, and a correct scoreboard.** Look at [the balls](https://krikbuzz-live-production-ffdae962.up.railway.app/api/matches/demo/balls?last=30)                                                          | [bowling](apps/server/src/services/bowling.ts), [engine](packages/shared/src/engine.ts), [tables](apps/server/src/db/schema.ts)                                                                                                                       | [engine](packages/shared/test/engine.test.ts), [200 full matches](packages/shared/test/simulator.test.ts), [bowling](apps/server/test/bowling.test.ts) |
| M3    | **Every ball to every fan within a second, and replay after a lost network.** Press "Send in 50 fans" and "Cut my connection" on [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof)                  | [hub](apps/server/src/realtime/hub.ts), [history](apps/server/src/services/history.ts), [client](apps/web/src/lib/matchFeed.ts)                                                                                                                       | [realtime](apps/server/test/realtime.test.ts), [load test](scripts/loadtest.ts)                                                                        |
| M4    | **Predictions, locked at the start of the over, one for each fan, with a live leaderboard.** Predict, then press "Send 10 predictions at once" on [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof) | [predictions](apps/server/src/services/predictions.ts), [locks](apps/server/src/db/locks.ts), [points](packages/shared/src/predictions.ts), [tab](apps/web/src/tabs/PredictTab.tsx)                                                                   | [predictions](apps/server/test/predictions.test.ts)                                                                                                    |
| M5    | **Chat for each match, 5 messages in 10 seconds, moderated.** A sixth message gets 429, a rude one 422                                                                                                                               | [chat](apps/server/src/services/chat.ts), [filter](apps/server/src/ai/abuseFilter.ts), [AI check](apps/server/src/ai/moderation.ts), [tab](apps/web/src/tabs/ChatTab.tsx)                                                                             | [chat](apps/server/test/chat.test.ts), [130 messages](apps/server/test/moderation.test.ts)                                                             |
| M6    | **A line for every ball from its data only, and answers from stored data or a refusal.** Try "Be the AI" on [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof), and Ask                              | [commentary](apps/server/src/services/commentary.ts), [the check](apps/server/src/ai/check.ts), [Ask](apps/server/src/services/ask.ts), [its rules](apps/server/src/services/askRouter.ts), [its functions](apps/server/src/services/askFunctions.ts) | [the check](apps/server/test/voices.test.ts), [40 questions](apps/server/test/askQuestions.test.ts), [165 more](apps/server/test/askRouter.test.ts)    |
| M7    | **Made for the phone, with loading, empty and error states, for keyboards and screen readers.** Hold the phone upright and sideways                                                                                                  | [app](apps/web/src/App.tsx), [styles](apps/web/src/styles.css), [announcements](apps/web/src/components/Announcer.tsx)                                                                                                                                | [browser tests](e2e/smoke.spec.ts)                                                                                                                     |
| G1    | **Two servers connected by Redis.** The live link needs only one. The tests run two                                                                                                                                                  | [bus](apps/server/src/infra/bus.ts), [lease](apps/server/src/infra/lease.ts), [timer](apps/server/src/services/runner.ts)                                                                                                                             | [redis](apps/server/test/redis.test.ts)                                                                                                                |
| G2    | **An innings summary with 3 highlights.** Open "First innings in brief" in the Live tab                                                                                                                                              | [summary](apps/server/src/services/inningsSummary.ts), [card](apps/web/src/components/SummaryCard.tsx)                                                                                                                                                | [summary](apps/server/test/inningsSummary.test.ts)                                                                                                     |
| Bonus | **Wicket alerts.** Tap Alerts                                                                                                                                                                                                        | [server](apps/server/src/services/push.ts), [phone](apps/web/src/lib/push.ts), [service worker](apps/web/src/sw.ts)                                                                                                                                   | [push](apps/server/test/push.test.ts)                                                                                                                  |
| Bonus | **Installable, with the scorecard offline.** Turn on flight mode and open the app again                                                                                                                                              | [service worker](apps/web/src/sw.ts), [saved scorecard](apps/web/src/lib/offline.ts), [manifest](apps/web/vite.config.ts)                                                                                                                             | [browser tests](e2e/smoke.spec.ts)                                                                                                                     |
| Bonus | **Ask by voice.** Ask, then Speak                                                                                                                                                                                                    | [voice](apps/web/src/lib/voice.ts), [tab](apps/web/src/tabs/AskTab.tsx)                                                                                                                                                                               | [browser tests](e2e/smoke.spec.ts)                                                                                                                     |
| Extra | **What if?** Change any ball and play the match on. Also from a big moment of the live match                                                                                                                                         | [engine](packages/shared/src/whatIf.ts), [page](apps/web/src/story/WhatIf.tsx)                                                                                                                                                                        | [engine](packages/shared/test/whatIf.test.ts), [browser tests](e2e/story.spec.ts)                                                                      |
| Extra | **Highlights in slow motion,** with a card of the best player to share                                                                                                                                                               | [page](apps/web/src/story/Highlights.tsx), [card](apps/web/src/story/shareCard.ts)                                                                                                                                                                    | [browser tests](e2e/story.spec.ts)                                                                                                                     |
| Extra | **Rooms with a QR code** and a ranking on the big screen                                                                                                                                                                             | [service](apps/server/src/services/rooms.ts), [pages](apps/web/src/rooms)                                                                                                                                                                             | [server](apps/server/test/rooms.test.ts), [browser tests](e2e/story.spec.ts)                                                                           |
| Extra | **3D stadium and cameras.** TV, Batter, Drone or Flat                                                                                                                                                                                | [scene](apps/web/src/stadium/scene.ts), [stands and sky](apps/web/src/stadium/arena.ts), [fallback](apps/web/src/lib/camera.ts)                                                                                                                       | [browser tests](e2e/redesign.spec.ts)                                                                                                                  |
| Extra | **Players, season and league table**                                                                                                                                                                                                 | [counting](apps/server/src/services/season.ts), [tab](apps/web/src/tabs/PlayersTab.tsx)                                                                                                                                                               | [season](apps/server/test/season.test.ts), [browser tests](e2e/redesign.spec.ts)                                                                       |
| Extra | **Real cricket:** live scores, results, fixtures, scorecards and points tables. Needs a free key                                                                                                                                     | [service](apps/server/src/services/world.ts), [daily limit](apps/server/src/services/cricketApi.ts), [pages](apps/web/src/cricket)                                                                                                                    | [server](apps/server/test/world.test.ts), [browser tests](e2e/cricket.spec.ts)                                                                         |
| Extra | **Players, teams and form rankings** from every men's and women's T20I and ODI, the IPL and the WPL at Cricsheet                                                                                                                     | [reader](apps/server/src/stats/sheet.ts), [import](apps/server/src/stats/importer.ts), [ratings](apps/server/src/stats/ratings.ts)                                                                                                                    | [server](apps/server/test/stats.test.ts), [browser tests](e2e/cricket.spec.ts)                                                                         |
| Extra | **Match effects and live reactions**                                                                                                                                                                                                 | [manager](apps/web/src/effects/manager.ts), [glass](apps/web/src/effects/glass.ts), [reactions](apps/server/src/realtime/reactions.ts)                                                                                                                | [effects](e2e/effects.spec.ts), [reactions](apps/server/test/reactions.test.ts)                                                                        |

![The page "Test it yourself", with live numbers of the server and four tests to start](docs/images/proof.jpg)

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    direction LR
    SW[Service worker<br/>offline page, push alerts] ~~~ UI[React app] --> FX[3D stadium,<br/>match effects]
  end
  subgraph Node["One Node process (run one or several)"]
    Hub[Realtime hub<br/>replay, then live,<br/>reactions once a second]
    API[REST routes]
    Runner[A timer for each match<br/>demo: every 2.5 s]
    Bowl[Bowl a ball<br/>one transaction]
    After[After the ball<br/>commentary, summary, push]
  end
  Browser -- REST --> API
  Browser <-- "WebSocket /ws?since=seq" --> Hub
  API -- simulate --> Bowl
  Runner --> Bowl
  Bowl -- 1. commit --> DB[(Postgres<br/>or PGlite)]
  Bowl -- 2. publish --> Bus{{Event bus<br/>Redis or memory}}
  Bowl -- 3. then --> After
  After --> Bus
  After -. "Gemini, then Groq" .-> LLM[AI model<br/>without it: templates]
  Bus <--> Hub
  Hub -- fill gaps --> DB
```

A ball is committed to the database first and published second. Everything that is slow or can fail, such as AI, happens after that and cannot delay it. Reactions come last of all: they are never stored, and a fan on a slow connection does not get them. With several servers, a lease in Redis decides which one bowls, and another one steps in when a ball is late.

| Folder            | What is in it                                                                     |
| ----------------- | --------------------------------------------------------------------------------- |
| `packages/shared` | Cricket engine, simulator, scoring and message types. Pure functions with no I/O. |
| `apps/server`     | Fastify API, WebSocket hub, AI layer, database schema and migrations              |
| `apps/web`        | React app and service worker                                                      |
| `scripts`         | Checks against a running server: load, rules, long history, win chance            |
| `e2e`             | Browser tests                                                                     |

## Run it locally

You need Node 22.12 or later. Docker, Postgres, Redis and API keys are not needed.

```sh
npm ci
npm run dev
```

Open the address that Vite prints, usually http://localhost:5173. To get an admin account or AI, copy `.env.example` to `.env`, fill in what you want, and restart.

To run it as in production, on http://localhost:3000:

```sh
npm run build
NODE_ENV=production JWT_SECRET=$(openssl rand -hex 32) npm start
```

## Environment variables

Everything is optional in development. An empty value counts as not set.

| Variable                                                        | Default          | Purpose                                                                                                                                                     |
| --------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                      | `development`    | Set to `production` when deployed                                                                                                                           |
| `PORT`                                                          | `3000`           | Port for the API, WebSocket and web app                                                                                                                     |
| `LOG_LEVEL`                                                     | `info`           | Log detail                                                                                                                                                  |
| `DATABASE_URL`                                                  | none             | Postgres. Without it, PGlite (an embedded Postgres) is used                                                                                                 |
| `DATA_DIR`                                                      | `.data/pglite`   | Where PGlite keeps its files                                                                                                                                |
| `REDIS_URL`                                                     | none             | Redis. Needed only to run more than one instance                                                                                                            |
| `JWT_SECRET`                                                    | none             | **Required in production**, at least 32 characters                                                                                                          |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                 | none             | The admin account, created or updated at startup                                                                                                            |
| `TRUST_PROXY`                                                   | `false`          | Set to `true` only behind a proxy that sets `X-Real-IP`, such as Railway                                                                                    |
| `BALL_INTERVAL_MS`                                              | `2500`           | Time between balls, 200 to 3000                                                                                                                             |
| `REPLAY_INTERVAL_MS`                                            | `5000`           | Time between two balls of a real match that is played again                                                                                                 |
| `MAX_SOCKETS`                                                   | `25000`          | Fans that one server accepts. More are asked to try again. This suits 512 MB of memory                                                                      |
| `KEEP_DAYS`                                                     | `2`              | Older balls are deleted, so the disk never fills up. All four matches add about 36 MB a day                                                                 |
| `GEMINI_API_KEY`, `GROQ_API_KEY`                                | none             | AI providers, each optional. Groq takes over when Gemini fails or is at its limit                                                                           |
| `GEMINI_MODEL`, `GROQ_MODEL`                                    | automatic        | Leave empty to pick from the provider's current model list                                                                                                  |
| `AI_PER_MINUTE`                                                 | `12`             | Most requests to Gemini per minute, shared by all features and instances                                                                                    |
| `AI_DAILY_BUDGET`                                               | `450`            | Most requests to Gemini per day, shared in the same way                                                                                                     |
| `AI_RESERVED_PER_DAY`                                           | `250`            | The part of the daily budget that only moderation and Ask may use                                                                                           |
| `GROQ_PER_MINUTE`, `GROQ_DAILY_BUDGET`, `GROQ_RESERVED_PER_DAY` | `8`, `90`, `60`  | The same three limits for Groq                                                                                                                              |
| `COMMENTARY_WARMING`                                            | `false`          | Writes commentary for the coming matches in the background. Set to `true` on the live app only                                                              |
| `CRICKET_API_KEY`                                               | none             | Live scores, fixtures and series of real cricket, from [CricketData](https://cricketdata.org). Without it, the Matches page says that they are switched off |
| `CRICKET_DAILY_LIMIT`                                           | 100              | Requests a day of the CricketData plan. The server never uses more                                                                                          |
| `STATS_IMPORT`                                                  | on in production | Reads the open files of [Cricsheet](https://cricsheet.org) for player statistics and rankings                                                               |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`        | none             | Wicket alerts. Make the keys with `npm run vapid:generate`. The subject is a `mailto:` or `https:` address                                                  |

## Tests

| Command                                                                     | What it checks                                                                            |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run lint`                                                              | ESLint and formatting                                                                     |
| `npm run typecheck`                                                         | Strict TypeScript in every package                                                        |
| `npm test`                                                                  | Unit, contract, realtime, prediction, chat and AI tests. No network, no Docker            |
| `npm run build && npm run test:e2e`                                         | Playwright in your installed Chrome: four screen sizes, reconnect, offline, accessibility |
| `npm run loadtest -- --url http://localhost:3000 --clients 50 --seconds 60` | Every ball to every client, once, in order, within 1 second. Exits with 1 if not          |
| `npm run livecheck -- --url http://localhost:3000`                          | The rules as a new fan meets them: 409, 429, 422, 403, and a reconnect                    |
| `npm run historytest -- --url http://localhost:3000 --clients 10`           | Many clients read every stored ball at once                                               |
| `npm run ai:check`                                                          | One live check of the AI provider. Needs a key                                            |

With `--reactions 5`, every client of the load test also sends five reactions a second.

To run the server tests on real Postgres and Redis, which adds the two-instance tests, use databases that nothing else is using:

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres \
TEST_REDIS_URL=redis://localhost:6379 npm run test:server
```

[ci.yml](.github/workflows/ci.yml) runs the first four on GitHub with every push. There the server tests also run on real Postgres and Redis.

`npm run commentary:warm` writes AI commentary for every match in advance: 1,708 different balls, in about 90 calls per language. A server with `COMMENTARY_WARMING=true` also does this in the background.

## Deployment

The live app runs on Railway with Postgres and Redis, and each push to `main` updates it. [docs/DEPLOY.md](docs/DEPLOY.md) has every step. The `Dockerfile` also works on any host that supports WebSockets. Migrations run at startup, and the server shuts down cleanly on SIGTERM.

## Known limits

- **No match here is played ball by ball right now.** The demo match is simulated from four scripts in a loop. The real matches are replays, and the app says so. Balls from a match in progress need a paid feed. With a free key, the app also lists the scores of real matches in progress. They can be 16 minutes old, because the free plan allows 100 requests a day, and the list says from when they are.
- **The season belongs to the demo league.** It covers the last 50 finished matches that are still stored. A replay of one real match has no season, so its cards show that match only.
- **Most AI commentary is written ahead.** The matches repeat, and the free AI plan allows 500 requests a day. A ball whose AI line is not ready yet, or was refused three times, shows a template line. Only AI lines carry the label "AI".
- **Balls are kept for two days.** Then they are deleted, so that the disk never fills up. `KEEP_DAYS` changes this.
- **PGlite is for one instance.** Use Postgres in production.
- **Without Redis, run one instance.** Two would each serve only their own balls quickly and would repair the rest from the database.
- **One Redis per deployment.** Two deployments that share one Redis would compete for the same ball timer.
- **Voice questions** need a browser with speech recognition. The button is hidden elsewhere.
- **On an iPhone,** Apple allows alerts only for apps on the Home Screen, and web pages cannot vibrate.

## Credits

The balls of the real matches contain information from [Cricsheet](https://cricsheet.org), which is made available under the [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/). The demo match is a simulation with real players, from the T20 squads that India and Australia named in November and December 2026. None of its balls were really bowled, and we have no connection to the teams or players.

## More

- [docs/API.md](docs/API.md): every endpoint and WebSocket message
- [docs/DECISIONS.md](docs/DECISIONS.md): choices and trade-offs
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md): how the hard parts work, with a demo script
