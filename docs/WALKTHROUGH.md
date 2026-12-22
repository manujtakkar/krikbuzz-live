# Walkthrough

Study notes for explaining Krikbuzz Live. Each part gives the idea first and then the place in the code.

## The app in one minute

A timer bowls a ball every 2.5 seconds. Each ball is written to the database in one transaction and then sent to every fan over a WebSocket. Everything else, such as commentary, summaries, alerts and the leaderboard, happens after the ball and cannot delay it.

Follow one ball through the code:

| Step                                                                | Where                                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| The timer decides that a ball is due                                | `tick()` in [runner.ts](../apps/server/src/services/runner.ts)                                                                                    |
| The match row is locked and the next ball is computed               | `bowlNextBall()` in [bowling.ts](../apps/server/src/services/bowling.ts), `nextDelivery()` in [simulator.ts](../packages/shared/src/simulator.ts) |
| The scorecard is updated                                            | `applyBall()` in [engine.ts](../packages/shared/src/engine.ts)                                                                                    |
| Predictions for a finished over are settled in the same transaction | `settlePredictions()` in [predictions.ts](../apps/server/src/services/predictions.ts)                                                             |
| After the commit, the ball is published                             | `bowl()` in [app.ts](../apps/server/src/app.ts)                                                                                                   |
| Every socket gets it                                                | `Room.receive()` in [hub.ts](../apps/server/src/realtime/hub.ts)                                                                                  |
| Commentary follows in its own message                               | `CommentaryService.onBall()` in [commentary.ts](../apps/server/src/services/commentary.ts)                                                        |

## How a reconnecting fan gets missed balls

Every ball has a number, `seq`, that goes up by one and never resets. So "what did I miss?" has an exact answer: everything after the last number I saw.

1. The phone loses its connection. `reconnectLater()` in [matchFeed.ts](../apps/web/src/lib/matchFeed.ts) waits a moment. The wait doubles each time and is random, so thousands of phones do not come back in the same instant (`backoffDelay()` in [backoff.ts](../apps/web/src/lib/backoff.ts)).
2. It connects again with the last number it has: `/ws?matchId=demo&since=1234`.
3. The server **first** adds the socket to the room, in "replay" mode. New balls for it now go into a buffer (`Hub.connect()` and `broadcast()` in [hub.ts](../apps/server/src/realtime/hub.ts)).
4. The server sends every ball after 1234, in order, 200 at a time (`Room.replay()`). They come from memory if they are among the last 1000, and from Postgres otherwise (`ballsAfter()`).
5. It sends the buffered balls, skipping any that were already sent (`flushBuffer()`).
6. The socket switches to live.

**Why this order matters.** If we read the old balls first and registered afterwards, a ball bowled between the two steps would be lost. Registering first means it lands in the buffer.

**A second safety net.** Redis can lose a message. The server remembers the last number it sent to each socket. If the next ball is not exactly one higher, it reads the missing ones from the database first. If the bus goes quiet altogether, `sweep()` looks in the database four times a second.

**Proof.** [realtime.test.ts](../apps/server/test/realtime.test.ts) disconnects, bowls, reconnects and checks for each ball once and in order, also while balls are bowled during the replay and with messages dropped on purpose.

## How the AI is stopped from inventing stats

The main idea: **the model never supplies a number.** Three designs do this.

**Ask the match.** The model works like a telephone operator. It gets the question and a list of 13 functions, and replies with the name of one, such as `top_scorer`. The server checks the arguments, reads the match state from the database, and writes the sentence itself. Common questions do not reach the model at all, because `routeByKeyword()` recognises them. If nothing fits, the fan gets a polite refusal.
See `answerQuestion()` in [ask.ts](../apps/server/src/services/ask.ts) and `ASK_FUNCTIONS` in [askFunctions.ts](../apps/server/src/services/askFunctions.ts).

**Commentary.** The model writes these words, so they are checked. It gets a small facts object for one ball (`ballFacts()`). Then `findCommentaryProblem()` in [ai/commentary.ts](../apps/server/src/ai/commentary.ts) and `findUngroundedClaim()` in [validate.ts](../apps/server/src/ai/validate.ts) reject the line if it has:

- a number that is not in the facts, also when written as a word, such as "fifty" or "hat-trick"
- a player who was not part of the ball, or any unknown name
- a detail that we do not know, such as "through the covers"
- something that did not happen, such as a boundary or a catch

A rejected line is asked for once more, and then a template is used.

**Innings summary.** The facts are computed in code. The same checks apply, and there must be exactly 3 highlights (`isGroundedSummary()` in [inningsSummary.ts](../apps/server/src/services/inningsSummary.ts)).

**Be open about this:** demo commentary is written by AI in batches from the ball data and then cached. The four scripts have 945 different balls, so 48 calls cover them. One call per ball would be over 34,000 a day. The app labels only AI lines as AI.

## How predictions are locked

**The risk.** A fan sees the first ball of the over go for six, and a slow request with "11+" arrives at the same moment. It must not count.

**The lock.** The ball transaction takes an exclusive lock on the match row (`FOR UPDATE`). A prediction takes a shared lock on the same row (`FOR SHARE`) and then checks whether the over has started. The two locks cannot be held together. So a prediction is either completely finished before the ball, or it waits, sees that the over has started, and gets a 409. Shared locks do not block each other, so fans do not slow each other down.
See `createPrediction()` in [predictions.ts](../apps/server/src/services/predictions.ts) and `hasOverStarted()` in [engine.ts](../packages/shared/src/engine.ts).

**No double predictions.** The database has a unique constraint on user, match, round, innings and over ([schema.ts](../apps/server/src/db/schema.ts)). If two requests arrive together, the database accepts one and rejects the other. Checking in code first would leave a gap between the check and the insert. `round` is included because the match loops, and without it a fan could predict each over only once ever.

**Settled once.** Scoring runs inside the ball transaction and changes only rows that are still `pending`. If the transaction fails, the ball and the points are both undone.

**Proof.** [predictions.test.ts](../apps/server/test/predictions.test.ts) sends identical requests together and expects exactly one to succeed. It also races predictions against the first ball.

## What breaks first at 100,000 fans

This is reasoning, not a measurement. We have tested 50 clients per instance.

**First: sending.** A ball message is about 0.8 KB. For 100,000 fans that is about 80 MB for every ball, or 32 MB each second, all from one Node process that runs on one core. Balls would be late long before the database had any trouble. Chat makes it worse, since every message also goes to everyone.

**The plan, in order:**

1. **Run more instances.** This already works: Redis carries each ball to all of them, and we tested two. The number of fans per instance has to be measured. If one instance can hold 5,000, then 20 are needed.
2. **Send less.** Send short ball messages, since most fields can be derived. Collect chat messages and send them a few times a second, and show each fan only a sample when chat is busy.
3. **Protect the first load.** Put a CDN in front of the web files, and cache the snapshot and the recent balls for one second. Then a rush of fans becomes one database read per second.
4. **Protect the ball.** Before each over, thousands of predictions arrive within seconds, and each briefly holds a shared lock that the ball must wait for. Put them in a queue that writes many at once, and close it when the over starts.
5. **Use a dedicated service.** Beyond that, a managed WebSocket or edge service can do the sending, with Postgres still as the source of truth.

**What does not need to change:** the ball timer writes one ball every 2.5 seconds however many fans there are, and AI calls depend on the number of balls, not fans, apart from chat checks and unusual questions.

## 3-minute demo

Before you start: open the site on a phone and a laptop, log in as a fan on the phone and as the admin on the laptop. Have a terminal ready with the load test command.

| Time | Do                                                         | Say                                                                                                                    |
| ---- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Show the Live tab on the phone                             | "This match never stops. There is a ball every 2.5 seconds, and you can watch without an account."                     |
| 0:20 | Predict the next over. Point to the lock                   | "I have one guess, and it locks with the first ball. The database guarantees both."                                    |
| 0:45 | Bowl a wicket from the admin panel                         | "Both screens change together. Only admins can do this, and the server checks."                                        |
| 1:05 | Put the phone in flight mode, wait 10 seconds, turn it off | "Watch the balls I missed. Each comes once, in order, before the live ones."                                           |
| 1:35 | Ask "Who is the top scorer?", then "Who will win?"         | "The model only chooses the question type. The number comes from our database. If the data has no answer, it says so." |
| 2:05 | Send a friendly chat message, then a rude one              | "There are two layers, a local filter and an AI check. If the AI is down, chat still works."                           |
| 2:25 | Start the load test, or show a finished run                | "Fifty clients. No ball lost, none twice, and the slowest well under a second."                                        |
| 2:45 | Open the Scorecard tab in flight mode                      | "It installs like an app, and the last scorecard works offline."                                                       |

Run the load test once before the demo so that you know the result. If the internet fails, the same demo works on a laptop with `npm run dev`.

## Ten likely questions

**1. Why WebSockets and not polling?**
With 50 fans polling each second, that is 50 requests a second to learn mostly nothing, and balls would still be up to a second late. With a WebSocket, the server sends each ball once, when it happens.

**2. What if the server crashes in the middle of a ball?**
The ball, the score and the prediction points are in one transaction, so either all are saved or none. Fans are told only after it is saved. After a restart, the match continues from the database.

**3. What if two servers bowl at the same time?**
The match row is locked, so the second one waits. Then it sees that a ball was just bowled and does nothing. A Redis lease normally makes sure that only one tries.

**4. What happens if Redis goes down?**
The match goes on. We froze Redis for 9 seconds with two servers running. The longest gap between balls was 2.8 seconds, and no ball was lost.

**5. Can someone make themselves an admin?**
No. Signup ignores any `role` that is sent and always creates a fan. The role is read from the database for every request, not from the token.

**6. Can a chat message trick the AI moderator?**
The local filter runs first, and the AI cannot overrule it. The message is given to the AI as data in JSON, and it must reply in a fixed format. Attempts like "ignore your rules" are also caught by the filter. No filter is perfect, so a real launch would also need reporting and human moderators.

**7. How do you know the scorecard is right?**
It is computed by one pure function, `applyBall`. The tests cover each extra and wicket type, and play 200 full matches to check that adding up all balls gives the stored score.

**8. Is the commentary really AI?**
When a key is set, yes, but most of it is written ahead in batches and stored, because the match repeats four scripts. Lines from templates are not labelled as AI.

**9. Why Postgres and not a document database?**
We rely on transactions, row locks and a unique constraint. Together they give us numbering without gaps, fair locking and no double predictions.

**10. What would you do next?**
Connect a real scoring feed in place of the simulator. The engine, the hub and the app would stay the same. Then archive old balls, measure how many fans one instance can hold, and add tools for chat moderators.
