# Krikbuzz Live

[![CI](https://github.com/manujtakkar/krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/manujtakkar/krikbuzz-live/actions/workflows/ci.yml)

A live cricket match centre for the phone, with several matches at once. Every ball reaches every fan within a second, a fan who loses the network misses nothing, and the AI cannot make up a fact.

**[Watch the match](https://krikbuzz-live-production-ffdae962.up.railway.app)** or **[test our claims yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof)**. Watching needs no account.

![A six on the live ground, with four matches in the list at the top, the scoreboard, the commentary and a card that says "You missed 3 balls"](docs/images/live.jpg)

## Try this first

1. **Open the match on a phone.** Two invented teams play for ever, one ball every 2.2 seconds. Tap an older ball in the list to see it again on the ground.
2. **Go to another match** in the list at the top, such as the [T20 World Cup final of 2024](https://krikbuzz-live-production-ffdae962.up.railway.app/m/ind-sa-2024). Three real matches are played again there, ball by ball.
3. **Turn on flight mode for ten seconds,** then turn it off. A card says what you missed, and every ball is in the list.
4. **Press हिन्दी, then Listen.** The line above the ground changes at once. The commentary comes in two languages, and as radio with the sound of the crowd.
5. **Open [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof).** Send in 50 fans, cut your connection, or try to get a lie past the AI check. The buttons run against the live server.
6. **Log in** to predict the next over, chat and ask questions. Ask "Which over had the most runs?", then "Who will win?". The second one is refused, because the answer is not in the data.

![Four phone screens: a six in the demo match, a wicket in the final of 2024 with its commentary in Hindi, an answer and a refusal from Ask, and the run chart of that final](docs/images/phones.jpg)

## What is different here

- **The ground shows the data.** The server stores a stroke and a direction with each ball. The flight of the ball, the fielder who gets it, the wagon wheel and the commentary all follow from that.
- **Real matches, and several at once.** Three real matches run beside the demo match. Each has its own ground, chat, predictions, alerts and commentary, and all scores are in the list at the top. Tests compare the final scorecards with the published ones: every batter, every bowler and the result. The public record does not say where the balls went, so there the ground does not pretend to know.
- **You do not have to believe us.** The page [Test it yourself](https://krikbuzz-live-production-ffdae962.up.railway.app/proof) runs our four hardest promises from your own device and shows the server's live numbers.
- **The AI may only use words that we know to be true or harmless.** Most filters look for bad words. We attacked ours with 69 invented lines and 46 got through, so we turned it around. Now none do.
- **Ask counts, it does not guess.** "Which over had the most runs?", "Where has Zaveri scored?" and "How many dot balls in the powerplay?" are counted on the stored balls while you wait. A model may choose what to count, but it never sees or writes a number.
- **The crowd is real.** When a fan holds up a card, it goes up in the stands on everyone's screen. Wickets and sixes appear between the chat messages, and a tap shows them again on the ground.
- **The win chance is calculated, not guessed.** Over 4,000 simulated matches, sides that it gave 75% won 76% of the time. For real matches we tested it on 551 internationals. It was too sure of itself, so we [corrected it](docs/DECISIONS.md#win-chance).
- **It keeps going when things break.** Without Redis, without AI, with a server gone or on a network that blocks WebSockets, the next ball still comes.

## What we measured

| Test                                                            | Result                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Live link, 50 clients for 60 seconds, with four matches running | All 1,200 deliveries, in order, at most 62 ms after the first client and 234 ms after the server wrote the ball |
| Live link, back after 8 seconds without network                 | All missed balls in order, 31 ms after the connection opened                                                    |
| One server with 1 CPU and 512 MB of memory                      | 25,000 fans at once. The last one had each ball after 223 ms                                                    |
| 20 clients read all of 250,000 balls while 50 fans watch        | All complete and in order. Live balls took 77 ms at most, and the server used 153 MB                            |
| 3,000 fans predict at the same time                             | 1,100 predictions a second, and never more than 2.6 seconds between two balls                                   |
| Redis is frozen for 9 seconds                                   | The match goes on, with 2.5 seconds between two balls at most and none lost                                     |
| The server that runs the match is killed just before a ball     | Another one bowls it, with 2.5 seconds between two balls at most in 5 tries                                     |

[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) says how, and what would break first with 100,000 fans.

## Every requirement, and how to check it

| Requirement                                                                 | See it                                                                                               | Tests                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Accounts, with roles checked on the server                                  | Sign up. `/simulate` answers 403 to a fan                                                            | [auth](apps/server/test/auth.test.ts)                                                                     |
| Every delivery stored with a number, and a correct scoreboard               | [The balls](https://krikbuzz-live-production-ffdae962.up.railway.app/api/matches/demo/balls?last=30) | [engine](packages/shared/test/engine.test.ts), [200 full matches](packages/shared/test/simulator.test.ts) |
| Every ball to every client within a second, and replay after a lost network | "Fill the ground" and "Lose the network"                                                             | [realtime](apps/server/test/realtime.test.ts), `npm run loadtest`                                         |
| Predictions: locked at the start of the over, one per fan, live leaderboard | Predict, and "Tap ten times"                                                                         | [predictions](apps/server/test/predictions.test.ts)                                                       |
| Chat: realtime, 5 messages in 10 seconds, moderated                         | Chat. A sixth message gets 429, a rude one 422                                                       | [chat](apps/server/test/chat.test.ts), [moderation](apps/server/test/moderation.test.ts)                  |
| A line of commentary for every ball, from its data only                     | Live, and "Be the AI"                                                                                | [the check](apps/server/test/voices.test.ts), [the service](apps/server/test/commentary.test.ts)          |
| Answers from stored data, or a refusal                                      | Ask                                                                                                  | [answers](apps/server/test/ask.test.ts), [165 questions](apps/server/test/askRouter.test.ts)              |
| Mobile layout, loading, empty and error states, keyboard and screen reader  | A phone, upright and sideways                                                                        | [browser tests](e2e/smoke.spec.ts), with an accessibility check of every tab at four sizes                |
| Two servers connected by Redis                                              | One server is enough for the live link. The tests run two                                            | [redis](apps/server/test/redis.test.ts)                                                                   |
| Innings summary with 3 highlights                                           | "First innings in brief" in the Live tab                                                             | [summary](apps/server/test/inningsSummary.test.ts)                                                        |
| Bonus: wicket alerts                                                        | Alerts                                                                                               | [push](apps/server/test/push.test.ts)                                                                     |
| Bonus: installable, with the scorecard offline                              | Turn on flight mode and open the app again                                                           | [browser tests](e2e/smoke.spec.ts)                                                                        |
| Bonus: ask by voice                                                         | Ask, then Speak                                                                                      | [browser tests](e2e/smoke.spec.ts), with a stand-in for the microphone                                    |

![The page "Test it yourself", with 250 of 250 deliveries passed and an invented fifty refused](docs/images/proof.jpg)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React PWA] --> SW[Service worker<br/>offline page, push alerts]
  end
  UI -- REST --> API
  UI -- "WebSocket /ws?since=seq" --> Hub
  subgraph Node["One Node process (run one or several)"]
    Runner[A runner for each match<br/>demo: every 2.2 s] --> Bowl
    API[Fastify routes] -- simulate --> Bowl[bowlNextBall<br/>one transaction]
    Bowl --> After[After the ball:<br/>commentary, summary, push]
    Hub[Realtime hub<br/>replay, then live]
  end
  Bowl -- commit --> DB[(Postgres<br/>or PGlite)]
  Bowl -- publish --> Bus{{Event bus<br/>Redis or memory}}
  After --> Bus
  Bus --> Hub
  Hub -- fill gaps --> DB
  Runner -- lease --> Redis[(Redis<br/>optional)]
  After -. "Gemini, then Groq, then templates" .-> LLM[LLM]
```

A ball is committed to the database first and published second. Everything that is slow or can fail, such as AI, happens after that and cannot delay it.

| Folder                      | What is in it                                                                     |
| --------------------------- | --------------------------------------------------------------------------------- |
| `packages/shared`           | Cricket engine, simulator, scoring and message types. Pure functions with no I/O. |
| `apps/server`               | Fastify API, WebSocket hub, AI layer, database schema and migrations              |
| `apps/web`                  | React app and service worker                                                      |
| `scripts/loadtest.ts`       | Load test                                                                         |
| `scripts/checkWinChance.ts` | Tests the win chance with real internationals                                     |
| `e2e`                       | Browser tests                                                                     |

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

| Variable                                                        | Default         | Purpose                                                                                                    |
| --------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                      | `development`   | Set to `production` when deployed                                                                          |
| `PORT`                                                          | `3000`          | Port for the API, WebSocket and web app                                                                    |
| `LOG_LEVEL`                                                     | `info`          | Log detail                                                                                                 |
| `DATABASE_URL`                                                  | none            | Postgres. Without it, PGlite (an embedded Postgres) is used                                                |
| `DATA_DIR`                                                      | `.data/pglite`  | Where PGlite keeps its files                                                                               |
| `REDIS_URL`                                                     | none            | Redis. Needed only to run more than one instance                                                           |
| `JWT_SECRET`                                                    | none            | **Required in production**, at least 32 characters                                                         |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                 | none            | The admin account, created or updated at startup                                                           |
| `TRUST_PROXY`                                                   | `false`         | Set to `true` only behind a proxy that sets `X-Real-IP`, such as Railway                                   |
| `BALL_INTERVAL_MS`                                              | `2200`          | Time between balls, 200 to 3000                                                                            |
| `REPLAY_INTERVAL_MS`                                            | `5000`          | Time between two balls of a real match that is played again                                                |
| `MAX_SOCKETS`                                                   | `25000`         | Fans that one server accepts. More are asked to try again. This suits 512 MB of memory                     |
| `KEEP_DAYS`                                                     | `7`             | Older balls are deleted, so the disk never fills up. A week of all four matches takes about 215 MB         |
| `GEMINI_API_KEY`, `GROQ_API_KEY`                                | none            | AI providers, each optional. Groq takes over when Gemini fails or is at its limit                          |
| `GEMINI_MODEL`, `GROQ_MODEL`                                    | automatic       | Leave empty to pick from the provider's current model list                                                 |
| `AI_PER_MINUTE`                                                 | `12`            | Most requests to Gemini per minute, shared by all features and instances                                   |
| `AI_DAILY_BUDGET`                                               | `450`           | Most requests to Gemini per day, shared in the same way                                                    |
| `AI_RESERVED_PER_DAY`                                           | `250`           | The part of the daily budget that only moderation and Ask may use                                          |
| `GROQ_PER_MINUTE`, `GROQ_DAILY_BUDGET`, `GROQ_RESERVED_PER_DAY` | `8`, `90`, `60` | The same three limits for Groq                                                                             |
| `COMMENTARY_WARMING`                                            | `false`         | Writes commentary for the coming matches in the background. Set to `true` on the live app only             |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`        | none            | Wicket alerts. Make the keys with `npm run vapid:generate`. The subject is a `mailto:` or `https:` address |

## Tests

| Command                                                                     | What it checks                                                                            |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run lint`                                                              | ESLint and formatting                                                                     |
| `npm run typecheck`                                                         | Strict TypeScript in every package                                                        |
| `npm test`                                                                  | Unit, contract, realtime, prediction, chat and AI tests. No network, no Docker            |
| `npm run build && npm run test:e2e`                                         | Playwright in your installed Chrome: four screen sizes, reconnect, offline, accessibility |
| `npm run loadtest -- --url http://localhost:3000 --clients 50 --seconds 60` | Every ball to every client, once, in order, within 1 second. Exits with 1 if not          |
| `npm run ai:check`                                                          | One live check of the AI provider. Needs a key                                            |

To run the server tests on real Postgres and Redis, which adds the two-instance tests, use databases that nothing else is using:

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres \
TEST_REDIS_URL=redis://localhost:6379 npm run test:server
```

[ci.yml](.github/workflows/ci.yml) runs these on GitHub with every push, except the last two. There the server tests also run on real Postgres and Redis.

`npm run commentary:warm` writes AI commentary for every match in advance: 1,708 different balls, in about 90 calls per language. A server with `COMMENTARY_WARMING=true` also does this in the background.

## Deployment

The live app runs on Railway with Postgres and Redis, and each push to `main` updates it. [docs/DEPLOY.md](docs/DEPLOY.md) has every step. The `Dockerfile` also works on any host that supports WebSockets. Migrations run at startup, and the server shuts down cleanly on SIGTERM.

## Known limits

- **No match here is being played right now.** The demo match is simulated from four scripts in a loop. The real matches are replays, and the app says so. Balls from a match in progress need a paid feed.
- **Most AI commentary is written ahead.** The matches repeat, and the free AI plan allows 500 requests a day. A ball whose AI line is not ready yet, or was refused three times, shows a template line. Only AI lines carry the label "AI".
- **Balls are kept for a week.** Then they are deleted, so that the disk never fills up. `KEEP_DAYS` changes this.
- **PGlite is for one instance.** Use Postgres in production.
- **Without Redis, run one instance.** Two would each serve only their own balls quickly and would repair the rest from the database.
- **One Redis per deployment.** Two deployments that share one Redis would compete for the same ball timer.
- **Voice questions** need a browser with speech recognition. The button is hidden elsewhere.

## Credits

The balls of the real matches contain information from [Cricsheet](https://cricsheet.org), which is made available under the [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/). The teams and players of the demo match are invented.

## More

- [docs/API.md](docs/API.md): every endpoint and WebSocket message
- [docs/DECISIONS.md](docs/DECISIONS.md): choices and trade-offs
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md): how the hard parts work, with a demo script
