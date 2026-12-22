# Deploy to Railway

This puts Krikbuzz Live on a public address, always on, with Postgres and Redis. It needs no earlier experience with Railway.

**Cost.** Railway is a paid service. When this was written (December 2026), the Hobby plan was $5 a month and included $5 of usage. Check [railway.com/pricing](https://railway.com/pricing) first, and set a usage limit in your workspace settings.

**Not yet tried.** The Docker image has been run and tested locally, on real Postgres and Redis. These Railway steps follow Railway's documentation, but have not been run against a real project. Where the documentation was unclear, the step says how to check.

## 1. Choose the region first

New services and databases are created in your preferred region, so set it before you create anything. Moving a database later means downtime.

1. Sign up at [railway.com](https://railway.com) and choose a plan.
2. Open your workspace or account settings and find the preferred region.
3. Choose **Southeast Asia (Singapore)**, the Railway region nearest to India.

## 2. Install the command line tool

In a terminal, in the project folder:

```sh
npm install -g @railway/cli
railway login
```

A browser window opens for the login.

## 3. Create the project and databases

```sh
railway init --name krikbuzz-live
railway add --database postgres
railway add --database redis
railway add --service web
```

The last command creates an empty service for the app and links this folder to it.

## 4. Set the variables

Keep the single quotes. They stop your terminal from changing the `${{…}}` references, which Railway fills in itself.

```sh
railway variable set --service web --skip-deploys \
  NODE_ENV=production \
  TRUST_PROXY=true \
  RAILWAY_DEPLOYMENT_DRAINING_SECONDS=15 \
  'DATABASE_URL=${{Postgres.DATABASE_URL}}' \
  'REDIS_URL=${{Redis.REDIS_URL}}'
```

Create the login secret. This sends it straight to Railway without showing it:

```sh
openssl rand -hex 32 | railway variable set JWT_SECRET --stdin --service web --skip-deploys
```

Set the admin account. Use your own email and a strong password of at least 8 characters. It is safest to add `ADMIN_PASSWORD` in the dashboard, under the `web` service's **Variables**, because commands stay in your terminal history.

```sh
railway variable set --service web --skip-deploys ADMIN_EMAIL=you@example.com
```

`ADMIN_EMAIL` and `ADMIN_PASSWORD` must both be set, or the server will not start.

Do not set `PORT`. Railway sets it.

### Optional: AI

Without a key, the app uses templates, the local chat filter and the keyword router. For AI, get a key from [Google AI Studio](https://aistudio.google.com/apikey) or [Groq](https://console.groq.com/keys), and add it in the dashboard as `GEMINI_API_KEY` or `GROQ_API_KEY`. You can set both; Gemini is tried first. Check the free-tier limits of your key, and set `AI_DAILY_BUDGET` below them. The default is 400 requests a day.

### Optional: wicket alerts

Run `npm run vapid:generate`. Add the two keys as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, and set `VAPID_SUBJECT` to `mailto:` followed by your email address. Keep the same keys for good: new ones cancel every existing subscription.

## 5. Deploy

```sh
railway up --service web
railway domain --service web
```

`railway up` uploads this folder, leaving out everything in `.gitignore`, and builds it. The build log should say that it uses the `Dockerfile`. If it does not, set the variable `RAILWAY_DOCKERFILE_PATH=Dockerfile` and run the command again.

`railway domain` prints your public address, ending in `.up.railway.app`. The database tables are created when the server starts.

## 6. Check the service settings

In the dashboard, open the `web` service and then **Settings**:

- **Region:** Southeast Asia, with 1 replica. Check the region of Postgres and Redis as well.
- **Healthcheck path:** `/api/health`. A new version then gets traffic only once it works.
- **Serverless:** off. Otherwise the app may sleep, and the match would stop.
- **Restart policy:** Always.

Run `railway up --service web` again if you changed any of these.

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
4. Open the address on a phone. Sign up, predict the next over, send a chat message and ask a question.
5. Log in as the admin and bowl a ball from the admin panel.
6. Turn on flight mode for 20 seconds, then turn it off. The feed should show "Catching up" and then continue with no gaps.

On an iPhone, wicket alerts need the app to be added to the Home Screen first.

If you added an AI key, `railway logs --service web` shows `Commentary cache checked` when the first batch is done, and lines in the feed are marked as AI.

## Later changes

- **New version:** `railway up --service web`. Fans reconnect by themselves and receive the balls they missed.
- **Deploy from GitHub instead:** push the project to a GitHub repository, then connect it in the service settings. Every push then deploys.
- **More instances:** raise the replica count. Redis already connects them, and one of them runs the ball timer.
- **Settings as code (optional):** `.railway/railway.ts` describes the same setup for a GitHub deployment. Replace `OWNER`, run `npm install --no-save railway`, then `railway config plan` to see the changes before `railway config apply`.

## If something goes wrong

Look at the log first: `railway logs --service web`.

| Problem                                                 | Likely cause                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `Invalid environment` and a list                        | A variable is missing or wrong. The list names it                                        |
| The log warns about embedded PGlite                     | `DATABASE_URL` is not set on the `web` service                                           |
| It cannot reach the database                            | The name in `${{Postgres.DATABASE_URL}}` must match the database's name in the dashboard |
| The address shows a Railway error page                  | The deployment failed, or the domain points to the wrong port                            |
| Everyone gets 429 at once                               | `TRUST_PROXY` is not `true`, so all fans look like one address                           |
| Balls are slow or missing after adding a second project | Two deployments share one Redis. Give each its own                                       |

To stop paying, delete the project in its settings. This also deletes its data.
