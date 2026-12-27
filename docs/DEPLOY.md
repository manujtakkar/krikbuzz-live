# Deploy to Railway

This puts Krikbuzz Live on a public address, always on, with Postgres and Redis. It needs no earlier experience with Railway.

**Cost.** This fits in the Railway Trial, a one-time credit of $5. **The Trial ends after 30 days, or earlier when the credit is used, and then the app stops.** Watch the usage page. After the Trial, the Hobby plan was $5 a month when this was written (December 2026). Check [railway.com/pricing](https://railway.com/pricing).

**Size.** The live app uses about 130 MB of memory. The Trial gives the database a disk of 0.5 GB. The four matches add about 36 MB of balls a day. The app keeps two days of them and deletes older ones. Look at the volume of Postgres now and then: Railway warns at 80%.

**Tried.** The live app was set up in the browser in this way in December 2026. Only `.railway/railway.ts` has not been tried on a real project.

## 1. Choose the region first

New services and databases are created in your preferred region, so set it before you create anything. Moving a database later means downtime.

In your Railway workspace or account settings, set the preferred region to **Southeast Asia (Singapore)**. It is the Railway region nearest to India.

## 2. Create the project and databases

1. Create a new project and name it `krikbuzz-live`.
2. Add a **PostgreSQL** database, and then a **Redis** database.
3. Check that their names are `Postgres` and `Redis`. The variables below refer to these names.

## 3. Connect the repository

1. In the project, add a service from a GitHub repository.
2. When GitHub asks which repositories Railway may read, choose only `krikbuzz-live`.
3. Use the branch `main`.

Railway may start a first deployment at once. It fails until the variables are set, which is expected.

## 4. Set the variables

Open the web service and then **Variables**. Railway fills in the `${{…}}` references itself, so type them exactly as shown. Do not set `PORT`.

| Variable                              | Secret  | Value                                                                                            |
| ------------------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                            | no      | `production`                                                                                     |
| `DATABASE_URL`                        | yes     | `${{Postgres.DATABASE_URL}}`                                                                     |
| `REDIS_URL`                           | yes     | `${{Redis.REDIS_URL}}`                                                                           |
| `JWT_SECRET`                          | **yes** | A new one, not the one from your `.env`. See below                                               |
| `ADMIN_EMAIL`                         | no      | The email for your admin account                                                                 |
| `ADMIN_PASSWORD`                      | **yes** | A strong password that you choose, at least 8 characters                                         |
| `TRUST_PROXY`                         | no      | `true`                                                                                           |
| `COMMENTARY_WARMING`                  | no      | `true`                                                                                           |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | no      | `15`                                                                                             |
| `GEMINI_API_KEY`                      | **yes** | Your key. Without it, the app uses templates                                                     |
| `GEMINI_MODEL`                        | no      | `gemini-3.5-flash-lite`, or the model in your `.env`                                             |
| `GROQ_API_KEY`                        | **yes** | Optional. Groq then takes over when Gemini cannot answer                                         |
| `CRICKET_API_KEY`                     | **yes** | Optional. A free key from [cricketdata.org](https://cricketdata.org), for scores of real matches |
| `VAPID_PUBLIC_KEY`                    | no      | From your `.env`, or `npm run vapid:generate`                                                    |
| `VAPID_PRIVATE_KEY`                   | **yes** | From the same pair                                                                               |
| `VAPID_SUBJECT`                       | no      | `mailto:` followed by your email address                                                         |

This makes a new login secret and copies it on a Mac without showing it. Paste it into `JWT_SECRET`:

```sh
openssl rand -hex 32 | tr -d '\n' | pbcopy
```

- The server does not start without `JWT_SECRET`, or with only one of `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Without the three `VAPID` variables, everything works except wicket alerts. Keep the same keys for good, because new ones cancel every existing subscription.
- `MAX_SOCKETS` and `KEEP_DAYS` need no value either. Their defaults suit a server with 0.5 GB of memory and a disk of 0.5 GB.
- The AI limits need no variables. The defaults are 12 requests a minute and 450 a day for Gemini, which fits its free tier of 15 and 500, and 8 and 90 for Groq, which fits 10 and 100. The larger Flash models allow far fewer free requests, so stay with Flash-Lite.

## 5. Check the service settings

Open the web service and then **Settings**:

- **Builder:** Dockerfile. Railway should find the `Dockerfile` by itself.
- **Healthcheck path:** `/api/health`. A new version then gets traffic only once it works.
- **Region:** Southeast Asia (Singapore), with 1 replica. Check Postgres and Redis as well.
- **Serverless:** off. Otherwise the app may sleep, and the match would stop.
- **Restart policy:** Always, or the nearest that your plan allows.
- **Start command:** empty. The `Dockerfile` has it.

## 6. Deploy

1. Deploy the web service. The database tables are created when the server starts.
2. In **Settings**, under **Networking**, generate a public domain. If Railway asks for a port, choose the one that the deploy log shows the server listening on.

## 7. Check the live link

Replace the address with yours:

```sh
export SITE=https://your-app.up.railway.app

curl $SITE/api/health
curl $SITE/api/matches
npm run loadtest -- --url $SITE --clients 50 --seconds 60
```

1. Health returns `{"status":"ok"}`.
2. Run the matches command twice, a few seconds apart. `lastSeq` must go up.
3. The load test must end with `PASS`. It needs `npm ci` to have been run once in this folder. The result also depends on your own internet connection.
4. Open the address on a phone. Predict the next over, send a chat message and ask a question.
5. Log in as the admin at `/account`, go back to the match, and bowl a ball from the admin panel.
6. Turn on flight mode for 20 seconds, then turn it off. The feed should show "Catching up" and then continue with no gaps.

On an iPhone, wicket alerts need the app to be added to the Home Screen first.

If you added an AI key, the deploy log shows `Commentary cache checked` when the first batch is done, and lines in the feed are marked as AI.

## Later changes

- **New version:** push to `main`. If automatic deployments are on for the service, Railway deploys it. Fans reconnect by themselves and receive the balls they missed.
- **More instances:** raise the replica count. Redis already connects them, and one of them runs the ball timer.
- **Settings as code (optional):** `.railway/railway.ts` describes the same setup for Railway's command line tool. The steps above do not use it.

## If something goes wrong

Look at the deploy log of the web service first.

| Problem                                                 | Likely cause                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `Invalid environment` and a list                        | A variable is missing or wrong. The list names it                                        |
| The log warns about embedded PGlite                     | `DATABASE_URL` is not set on the web service                                             |
| It cannot reach the database                            | The name in `${{Postgres.DATABASE_URL}}` must match the database's name in the dashboard |
| The address shows a Railway error page                  | The deployment failed, or the domain points to the wrong port                            |
| Everyone gets 429 at once                               | `TRUST_PROXY` is not `true`, so all fans look like one address                           |
| Balls are slow or missing after adding a second project | Two deployments share one Redis. Give each its own                                       |

To stop paying, delete the project in its settings. This also deletes its data.
