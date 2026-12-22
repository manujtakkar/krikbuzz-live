# Krikbuzz Live

A realtime, mobile-first cricket match centre with AI. A demo T20 match between two invented teams is always live: a ball every 2.5 seconds, for ever. Fans watch without an account. After logging in they predict the runs in the next over, chat, and ask questions about the match.

**What it does**

- **Live feed.** Every ball reaches every fan in order. A fan who loses the connection gets each missed ball exactly once.
- **Predictions.** One guess per over, locked when the over starts, with a live leaderboard.
- **Fan chat.** Rate limited and moderated in English and Hinglish.
- **AI that cannot invent numbers.** Commentary and innings summaries are checked against the ball data. Answers are built from the database, and the model only picks which question is being asked.
- **Extras.** Installable app with an offline scorecard, wicket push alerts, and voice questions.

Every AI feature has a fallback, so the whole app works with no API key.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React PWA] --> SW[Service worker<br/>offline page, push alerts]
  end
  UI -- REST --> API
  UI -- "WebSocket /ws?since=seq" --> Hub
  subgraph Node["One Node process (run one or several)"]
    Runner[Match runner<br/>every 2.5 s] --> Bowl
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

| Folder                | What is in it                                                                     |
| --------------------- | --------------------------------------------------------------------------------- |
| `packages/shared`     | Cricket engine, simulator, scoring and message types. Pure functions with no I/O. |
| `apps/server`         | Fastify API, WebSocket hub, AI layer, database schema and migrations              |
| `apps/web`            | React app and service worker                                                      |
| `scripts/loadtest.ts` | Load test                                                                         |
| `e2e`                 | Browser smoke tests                                                               |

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

| Variable                                                 | Default        | Purpose                                                                                                    |
| -------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                               | `development`  | Set to `production` when deployed                                                                          |
| `PORT`                                                   | `3000`         | Port for the API, WebSocket and web app                                                                    |
| `LOG_LEVEL`                                              | `info`         | Log detail                                                                                                 |
| `DATABASE_URL`                                           | none           | Postgres. Without it, PGlite (an embedded Postgres) is used                                                |
| `DATA_DIR`                                               | `.data/pglite` | Where PGlite keeps its files                                                                               |
| `REDIS_URL`                                              | none           | Redis. Needed only to run more than one instance                                                           |
| `JWT_SECRET`                                             | none           | **Required in production**, at least 32 characters                                                         |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                          | none           | The admin account, created or updated at startup                                                           |
| `TRUST_PROXY`                                            | `false`        | Set to `true` only behind a proxy that sets `X-Real-IP`, such as Railway                                   |
| `BALL_INTERVAL_MS`                                       | `2500`         | Time between balls, 200 to 3000                                                                            |
| `GEMINI_API_KEY`, `GROQ_API_KEY`                         | none           | AI providers. Gemini is tried first                                                                        |
| `GEMINI_MODEL`, `GROQ_MODEL`                             | automatic      | Leave empty to pick from the provider's current model list                                                 |
| `AI_PER_MINUTE`                                          | `12`           | Most AI requests per minute, shared by all features and instances                                          |
| `AI_DAILY_BUDGET`                                        | `450`          | Most AI requests per day, shared in the same way                                                           |
| `AI_RESERVED_PER_DAY`                                    | `250`          | The part of the daily budget that only moderation and Ask may use                                          |
| `COMMENTARY_WARMING`                                     | `false`        | Writes commentary for the scripted matches in the background. Set to `true` on the live app only           |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | none           | Wicket alerts. Make the keys with `npm run vapid:generate`. The subject is a `mailto:` or `https:` address |

## Tests

| Command                                                                     | What it checks                                                                            |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run lint`                                                              | ESLint and formatting                                                                     |
| `npm run typecheck`                                                         | Strict TypeScript in every package                                                        |
| `npm test`                                                                  | Unit, contract, realtime, prediction, chat and AI tests. No network, no Docker            |
| `npm run build && npm run test:e2e`                                         | Playwright in your installed Chrome: phone and desktop, reconnect, offline, accessibility |
| `npm run loadtest -- --url http://localhost:3000 --clients 50 --seconds 60` | Every ball to every client, once, in order, within 1 second. Exits with 1 if not          |
| `npm run ai:check`                                                          | One live check of the AI provider. Needs a key                                            |

To run the server tests on real Postgres and Redis, which adds the two-instance tests, use databases that nothing else is using:

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres \
TEST_REDIS_URL=redis://localhost:6379 npm run test:server
```

`npm run commentary:warm` writes AI commentary for all four scripted matches in advance: 945 different balls in about 48 calls. A server with `COMMENTARY_WARMING=true` also does this in the background.

## Deployment

The target is Railway with Postgres and Redis. Follow [docs/DEPLOY.md](docs/DEPLOY.md). The `Dockerfile` also works on any host that supports WebSockets. Migrations run at startup, and the server shuts down cleanly on SIGTERM.

## Known limits

- **Every ball is kept.** That is about 34,560 rows a day, and `since=0` returns all of them. A long-running deployment needs an archive job.
- **PGlite is for one instance.** Use Postgres in production.
- **Without Redis, run one instance.** Two would each serve only their own balls quickly and would repair the rest from the database.
- **One Redis per deployment.** Two deployments that share one Redis would compete for the same ball timer.
- **The match runs on scripts.** There are four, played in a loop, so a dedicated fan could learn them.
- **Voice questions** need a browser with speech recognition. The button is hidden elsewhere.
- **Load** has been tested with 50 clients per instance, not thousands. [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) covers what would break first.

## More

- [docs/API.md](docs/API.md): every endpoint and WebSocket message
- [docs/DECISIONS.md](docs/DECISIONS.md): choices and trade-offs
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md): how the hard parts work, with a demo script
