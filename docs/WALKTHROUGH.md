# Walkthrough

Study notes for explaining Krikbuzz Live. Each part gives the idea first and then the place in the code.

## Three answers to know by heart

Short enough to say from memory. Each has a longer part below.

**How does a fan who reconnects get the missed balls?**
Every ball has a number that goes up by one and never starts again. My phone remembers the last one it saw. When it comes back, it asks for everything after that number. The server first puts my phone on the list for new balls and holds those back. Then it sends the missed ones in order, and after them the ones it held back. So nothing is lost in between, and nothing comes twice. [More](#how-a-reconnecting-fan-gets-missed-balls)

**How do you stop the AI from inventing stats?**
The AI never gives us a number. When a fan asks something, it only picks which question was meant, from a list of 24. Our code counts in the database and writes the sentence. For commentary the AI does write the words, but a program checks every word and number against that one ball, and throws away a line with anything it does not know. If the data has no answer, such as who will win, we say so. [More](#how-the-ai-is-stopped-from-inventing-stats)

**What breaks first at 100,000 fans?**
Memory for open connections. One small server holds 25,000 fans, and then it asks the rest to try again instead of crashing. So we would run six of them. That already works, because Redis passes each ball to all servers. Next comes bandwidth, at 40 MB a second. The database is not the problem: it stores one ball every 2.5 seconds, however many fans watch. [More](#what-breaks-first-at-100000-fans)

## The app in one minute

There are four matches, and each has its own timer. In the demo match a ball is bowled every 2.5 seconds. Each ball is written to the database in one transaction and then sent to every fan over a WebSocket. Everything else, such as commentary, summaries, alerts and the leaderboard, happens after the ball and cannot delay it. The ground on the screen is drawn from the same stored ball: its stroke, its direction and its runs.

Follow one ball through the code:

| Step                                                                | Where                                                                                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The timer decides that a ball is due                                | `tick()` in [runner.ts](../apps/server/src/services/runner.ts)                                                                                         |
| The match is locked, and its source gives the next ball             | `bowlNextBall()` in [bowling.ts](../apps/server/src/services/bowling.ts), `sourceOf()` in [ballSources.ts](../apps/server/src/services/ballSources.ts) |
| The scorecard is updated                                            | `applyBall()` in [engine.ts](../packages/shared/src/engine.ts)                                                                                         |
| Predictions for a finished over are settled in the same transaction | `settlePredictions()` in [predictions.ts](../apps/server/src/services/predictions.ts)                                                                  |
| After the commit, the ball is published                             | `bowl()` in [app.ts](../apps/server/src/app.ts)                                                                                                        |
| Every socket gets it                                                | `Room.receive()` in [hub.ts](../apps/server/src/realtime/hub.ts)                                                                                       |
| Commentary follows in its own message                               | `CommentaryService.onBall()` in [commentary.ts](../apps/server/src/services/commentary.ts)                                                             |
| The phone turns the ball into a picture                             | `planPlay()` in [ground.ts](../apps/web/src/lib/ground.ts), drawn by [Ground.tsx](../apps/web/src/components/Ground.tsx)                               |
| A six or a wicket gets its effect                                   | `EffectsManager` in [manager.ts](../apps/web/src/effects/manager.ts)                                                                                   |

## How several matches run at once

The list of matches is in [matches.ts](../packages/shared/src/matches.ts). Everything else in the app takes the id of a match: its balls, its timer, its room of sockets, its chat, predictions and alerts. So a second match needed no second version of anything.

**Two kinds of matches, one kind of source.** A source answers two questions: how does this match start, and what is the next ball after this state? The demo match uses the simulator. The three real matches use a record of what happened, imported from Cricsheet (`simulator` and `replays` in [ballSources.ts](../apps/server/src/services/ballSources.ts), `nextRecordedBall()` in [recordings.ts](../apps/server/src/services/recordings.ts)). A live feed would be a third source. The engine, the hub, the AI and the app do not know the difference.

**The scorecard proves the record.** The record holds only what a scorer would write down. Who is on strike, who comes in next and what the total is, our engine works out by itself. At the end it has to arrive at the published scorecard, and [realMatches.test.ts](../apps/server/test/realMatches.test.ts) checks that for every batter and bowler.

**The list at the top.** A fan gets every ball of the match on their screen, and only the scores of the others, every 5 seconds (`shareScores()` in [hub.ts](../apps/server/src/realtime/hub.ts)). One read of the database serves all fans of a server. Each match has a page of its own, such as `/m/ind-sa-2024`, so a link can be shared.

## How a reconnecting fan gets missed balls

Every ball has a number, `seq`, that goes up by one and never resets. So "what did I miss?" has an exact answer: everything after the last number I saw.

1. The phone loses its connection. `reconnectLater()` in [matchFeed.ts](../apps/web/src/lib/matchFeed.ts) waits a moment. The wait doubles each time and is random, so thousands of phones do not come back in the same instant (`backoffDelay()` in [backoff.ts](../apps/web/src/lib/backoff.ts)).
2. It connects again with the last number it has: `/ws?matchId=demo&since=1234`.
3. The server **first** adds the socket to the room, in "replay" mode. New balls for it now go into a buffer (`Hub.connect()` and `broadcast()` in [hub.ts](../apps/server/src/realtime/hub.ts)).
4. The server sends every ball after 1234, in order, 200 at a time (`Room.replay()`). They come from memory if they are among the last 1000, and from Postgres otherwise (`ballsAfter()`). The next 200 follow only when these have left the server.
5. It sends the buffered balls, skipping any that were already sent (`flushBuffer()`).
6. The socket switches to live.
7. The app adds up what was missed and says it: "You missed 4 balls. 7 runs, 1 wicket." (`sumUpMissed()` in [feed.ts](../apps/web/src/lib/feed.ts)).

**Why this order matters.** If we read the old balls first and registered afterwards, a ball bowled between the two steps would be lost. Registering first means it lands in the buffer.

**What if someone asks for everything?** The demo match never ends, so "everything" would be 122 MB after four days. A client that was away for up to 3,000 balls, about two hours, gets exactly what it missed. After that, or with `since=0`, it gets the match before this one and this one, from their first ball (`replayFrom()` in [matches.ts](../apps/server/src/services/matches.ts)). We tested it with 168,000 stored balls: 50 clients that all started at 0 were live within a second, and every later ball reached them within 5 ms on one machine.

**A second safety net.** Redis can lose a message. The server remembers the last number it sent to each socket. If the next ball is not exactly one higher, it reads the missing ones from the database first. If the bus goes quiet altogether, `sweep()` looks in the database four times a second.

**When the network itself is the problem.** In a lift, a connection can hang without an answer. The app gives up on it after 10 seconds and tries again. Other networks block WebSockets but not web pages. After three sockets that did not open, the app gets the balls after its last number over HTTP and says "Delayed", until a socket works again (`fetchNews()` in [matchFeed.ts](../apps/web/src/lib/matchFeed.ts)).

**Proof.** [realtime.test.ts](../apps/server/test/realtime.test.ts) disconnects, bowls, reconnects and checks for each ball once and in order, also while balls are bowled during the replay and with messages dropped on purpose. Anyone can repeat it on the live server: open `/proof` and press the first button.

## How the AI is stopped from inventing stats

The main idea: **the model never supplies a number.** Three designs do this.

**Ask the match.** The model works like a telephone operator. It gets the question and a list of 24 functions, and replies with the name of one, such as `top_scorer`. The server checks the arguments, reads the match state from the database, and writes the sentence itself. Common questions do not reach the model at all, because `routeByKeyword()` recognises them. If nothing fits, the fan gets a polite refusal.
See `answerQuestion()` in [ask.ts](../apps/server/src/services/ask.ts), `ROUTES` in [askRouter.ts](../apps/server/src/services/askRouter.ts) and `ASK_FUNCTIONS` in [askFunctions.ts](../apps/server/src/services/askFunctions.ts).

**The rules work in three steps.** First they refuse what we do not store, such as predictions, other matches and dropped catches. Then they read everything the question says: the player, the side, the innings, the overs, and what is to be counted. Then they choose: a count, the figures of a player, or the first line of `ROUTES` that fits. Hinglish is turned into English first ([askHinglish.ts](../apps/server/src/services/askHinglish.ts)).

**The rules answer only when they know every word** (`knowsEveryWord()` in [askWords.ts](../apps/server/src/services/askWords.ts)). One unknown word can turn a question around, as in "Owen hit six sixes in one over. Which bowler cried?" Then the model is asked. It is told to choose "none" for reasons, injuries, other matches and players who are not in this one. If it names a player who is not in this match anyway, the server refuses. [askQuestions.test.ts](../apps/server/test/askQuestions.test.ts) has 20 questions to answer and 20 to refuse, with invented players, false claims, Hinglish and orders to the AI.

**One function is a form.** `count` can count nine things, by batter, bowler, pair, over or part of the ground, for any player, side or range of overs (`countForm` in [askCount.ts](../apps/server/src/services/askCount.ts)). So "Which over had the most runs?" and "Where has Owen scored?" need no code of their own. The model may fill in the form, but it never sees the result. The tests add up the raw balls in a second way and compare.

**Commentary.** The model writes these words, so every line is checked before a fan sees it (`checkLine()` in [check.ts](../apps/server/src/ai/check.ts)). The check works the other way round from a normal filter:

- **It does not look for bad words. It knows which words are allowed, and refuses the rest.** A line may use words that claim nothing ("lovely", "timing"), words for things that did happen on this ball ("caught" only after a catch, "covers" only if the ball went there), and the names and numbers of this ball. Everything else is refused, also what nobody thought of.
- **Why:** we attacked our own first version, which did look for bad claims, with 69 invented lines. It let 46 of them through, such as invented streaks and records. The new one lets none through. Lines of every kind that got past are now tests, in [voices.test.ts](../apps/server/test/voices.test.ts).
- **Hindi has the same check with its own lists** ([hindiWords.ts](../apps/server/src/ai/hindiWords.ts)).
- **The prompt shows a few example lines,** and a test runs each of them through the same check.
- **A refused line goes back to the model with the reason.** After three failures the ball keeps a template, and templates are never labelled as AI.
- **Stored lines are checked again each time they are used,** so a stricter rule works at once on everything we have.

Anyone can try to fool it: on `/proof`, "Be the AI" takes a line about the latest ball and shows the verdict. The same page lists real lines that were refused.

**Innings summary.** The facts are computed in code. Every word and number is checked in the same way, and there must be exactly 3 highlights (`findSummaryProblem()` in [inningsSummary.ts](../apps/server/src/services/inningsSummary.ts)).

**Be open about this:** the commentary is written by AI in batches from the ball data and then stored. All matches together have 1,708 different balls, so about 90 calls cover them in one language. One call per ball would be over 34,000 a day for the demo match alone. The match being played comes first, in both languages. The app labels only AI lines as AI.

**The win chance is not AI either.** It is worked out backwards from the last ball, with the same odds the simulator uses (`winChance()` in [winChance.ts](../packages/shared/src/winChance.ts)). Over 4,000 simulated matches, sides that it gave 75% won 76% of the time. Ask still refuses to say who will win, because that answer is not in the match data.

## How the 3D stadium works

**The score comes first.** The page loads without the stadium. Then `Stadium3D.tsx` loads [scene.ts](../apps/web/src/stadium/scene.ts), which has three.js in it. If that fails, the flat ground stays.

**One function moves everything.** For each ball, `movesOf` in [ground.ts](../apps/web/src/lib/ground.ts) says where the ball goes and who runs. The flat ground and the stadium both draw its answer.

**Each fan in the stands is one point.** A small program on the graphics chip turns the point into a head and shoulders, in the colour of a team, and makes it jump after a four, a six or a wicket. The whole crowd is drawn in one step, so a full stadium stays smooth.

**A slow device is noticed.** The page measures its own frames. When they come too slowly, it first draws fewer pixels, and then goes back to the flat ground.

## How "What if?" works

`GET /api/matches/:id/film` sends every ball of a match once. Everything after that happens on the device: `scenesOf` folds the balls with the same `applyBall` as the server, so there is a score before and after each ball.

A changed ball keeps the batter, the bowler and the moment, and gets the new result. Then `playEndings` plays the rest ten thousand times, with the odds of our simulator. It plays only the score, so it takes a few hundredths of a second near the end of a match, and about a seventh of a second for a whole one on our test computer. For real matches the share is corrected with what 551 real internationals taught us, as in the win meter. "Play it out" is one full ending with players, bowlers and shots, and it must be legal: at most four overs for a bowler, and never two in a row.

The code is in [whatIf.ts](../packages/shared/src/whatIf.ts), and the pages are in [story](../apps/web/src/story).

## How rooms work

A room is a code and a list of members. Joining with a name creates a guest account whose password nobody knows, and the phone keeps its token. So predictions, locks and points are the same code as for everybody else. Only predictions made after joining count, so everybody starts at zero. The big screen asks for the ranking every two seconds. It shows who has predicted, but the server never sends what they said before the over is done.

The QR code is drawn on the device by [our own code](../apps/web/src/lib/qr.ts), so no other website learns the link.

## How the match effects work

**One manager, one canvas.** `EffectsManager` in [manager.ts](../apps/web/src/effects/manager.ts) decides which event gets an effect, how big, and when to leave it out. The canvas lies over the page and lets every tap through. It is hidden while nothing plays.

**An effect is a function of time.** `draw(context, time)` paints one moment of it: the ball on its way, the cracks, the falling pieces. There is no animation library. Random numbers come from the number of the ball, so every fan sees the same cracks, and a test can look at any moment.

**Only live balls.** The feed tells the manager about a ball only when it happens (`MatchFeed.onLive`). A replayed ball, a page load or an older ball that a fan taps never breaks the glass.

**The side is data.** A six is stored with one of eight directions ([simulator.ts](../packages/shared/src/simulator.ts)). They come from random numbers of their own, so adding them changed no result and no stored commentary.

**Reactions can never delay a ball.** Each server adds up its own reactions and sends one sum a second to the others, and one a second to its fans. They are not stored and have no number. A fan who is catching up or has a slow connection goes without them. See [reactions.ts](../apps/server/src/realtime/reactions.ts).

## How predictions are locked

**The risk.** A fan sees the first ball of the over go for six, and a slow request with "11+" arrives at the same moment. It must not count.

**The lock.** The next ball takes the match alone (`takeMatch()`). A prediction shares it (`shareMatch()`) and then checks whether the over has started. The two cannot be held together. So a prediction is either completely finished before the ball, or it waits, sees that the over has started, and gets a 409. Predictions do not block each other, so fans do not slow each other down.
See [locks.ts](../apps/server/src/db/locks.ts), `createPrediction()` in [predictions.ts](../apps/server/src/services/predictions.ts) and `hasOverStarted()` in [engine.ts](../packages/shared/src/engine.ts).

**A good story to tell: the ball was starving.** The first version used row locks, and all tests passed. Then we let 40 fans predict without a pause on a real Postgres, and the ball waited up to 2.3 seconds: new predictions kept joining the shared lock in front of it. Postgres advisory locks queue fairly, so now whoever comes after a waiting ball waits behind it. The ball waited at most 5 ms in the same test. With a slow database it also queued for a connection, so it now has its own.

**No double predictions.** The database has a unique constraint on user, match, round, innings and over ([schema.ts](../apps/server/src/db/schema.ts)). If two requests arrive together, the database accepts one and rejects the other. Checking in code first would leave a gap between the check and the insert. `round` is included because the match loops, and without it a fan could predict each over only once ever.

**Settled once.** Scoring runs inside the ball transaction and changes only rows that are still `pending`. If the transaction fails, the ball and the points are both undone.

**Proof.** [predictions.test.ts](../apps/server/test/predictions.test.ts) sends identical requests together and expects exactly one to succeed. It also races predictions against the first ball. On `/proof`, one button sends ten predictions for the same over at once, and exactly one is accepted.

## What breaks first at 100,000 fans

We measured it instead of guessing. One server was limited to 1 CPU and 512 MB, like the live one, with the fans in other containers on the same computer. Every fan had every ball, once and in order:

| Fans on one small server                  | Ball at the last fan after | CPU | Memory      |
| ----------------------------------------- | -------------------------- | --- | ----------- |
| 1,000                                     | 26 ms                      | 2%  | 103 MB      |
| 5,000                                     | 63 ms                      | 5%  | 118 MB      |
| 10,000                                    | 101 ms                     | 10% | 159 MB      |
| 20,000                                    | 190 ms                     | 16% | 245 MB      |
| 25,000, while 5,000 more were turned away | 223 ms                     | 24% | 299 MB      |
| 40,000, before we added the limit         | The server died            |     | Over 512 MB |

**First: memory for open connections.** Sending a ball is cheap, because each ball is turned into text once and shared. But every open socket costs about 7 KB before anything is sent. At 40,000 the system killed the server, which dropped everyone. So a server now accepts at most 25,000 (`MAX_SOCKETS`) and politely turns the rest away. A full server is better than a dead one.

**The plan, in order:**

1. **Run more servers.** 100,000 fans need at least 4 of these small ones; 6 leave room for one to fail. This already works: Redis carries each ball to all of them, and we tested two, also when one was killed.
2. **Watch the bandwidth.** A fan gets about 1 KB per ball, so 100,000 fans need 40 MB a second, or 144 GB an hour. Shorter messages come next, since most fields can be derived. Chat goes to everyone too, so a busy chat has to be sampled. Reactions are cheap, because they are added up: one short message a second for each fan, however many react. We let 3,000 fans send 15,000 a second to one small server. Every ball still came within 60 ms, and it used a third of its CPU.
3. **Protect the first load.** Put a CDN in front of the web files, and cache the snapshot and recent balls for one second. A rush of fans then becomes one database read a second.
4. **Batch the predictions.** One small server took about 1,100 predictions a second from 3,000 fans at once, and the longest gap between two balls was 2.6 seconds. If 20,000 fans predict in the last ten seconds before an over, that has to be spread over servers, and Postgres should get them in groups.
5. **Use a dedicated service.** Beyond that, a managed WebSocket or edge service can do the sending, with Postgres still as the source of truth.

**What does not need to change:** the timers write the same number of balls however many fans there are, and AI calls depend on the number of balls, not fans, apart from chat checks and unusual questions.

## Check it on your phones

These steps need a real phone, a finger and a voice, so no test can do them for you. They take about ten minutes for both phones. Everything else in the list was tested on the live link with Chrome.

**Android, in Chrome**

1. Open the live link and wait until the top says "Live".
2. Menu ⋮ → "Add to Home screen" (or "Install app") → "Install".
3. Open Krikbuzz from the home screen. There is no address bar now.
4. Tap "Alerts", then "Allow". The button says "Alerts on". Lock the phone and wait for a wicket. In the demo match one falls every 34 seconds on average. A tap on the alert opens the match. Tap "Alerts on" when you have seen enough of them.
5. Turn on flight mode, swipe the app away and open it again. The top says "Offline", and the board says "Saved scorecard from" with the time. The Scorecard tab still works.
6. Turn flight mode off. The balls go on by themselves, and a card says how many you missed.
7. Log in, open "Ask" and tick "Read answers aloud". Tap "Speak", allow the microphone and say "Which over had the most runs?". Then say "Who will win?", which is refused.
8. Go back to "Live" and tap anywhere once. The next wicket makes the phone vibrate. Browsers allow that only after a tap.

**iPhone, iOS 16.4 or later, in Safari**

1. Open the live link. Share menu → "Add to Home Screen" → "Add". If there is a switch "Open as Web App", leave it on.
2. Open Krikbuzz from the Home Screen. The app there counts as another device, so it gets a fan of its own.
3. Do steps 4 to 6 from above. In Safari itself, "Alerts" shows these steps instead, because Apple allows alerts only for apps on the Home Screen.
4. For voice, Dictation has to be on: Settings → General → Keyboard → Enable Dictation. Some versions of iOS allow speech only in Safari and not in an app on the Home Screen. Then the app says so, and the same question works in Safari.
5. iPhones do not let web apps vibrate. The stumps break without it.

## 2-minute demo: the judges play

**Before you start**

- Laptop on the projector, with two tabs. Tab 1: open `/room` and press "Open a room on this screen". Tab 2: open `/what-if`. It starts at the catch of the 2024 final.
- One phone for you, joined to the room and with the installed app.
- Open the room shortly before, while an innings is between over 2 and over 14. Near its end there is no next over to predict.
- Go through it once before in the same room, on the same Wi-Fi, so that you know what comes.

| Time | Do                                                                            | Say                                                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Tab 1. Point at the QR code                                                   | "Please scan this and type a name. No login. You are now in a live match, a ball every 2.5 seconds."                                                                                                      |
| 0:20 | Names appear. Ask everybody to choose a band for the next over                | "One call for each over. It locks with the first ball, and the database allows only one, even if you tap ten times. The tick says who has called, but not what."                                          |
| 0:40 | Tab 2. Drag along the graph, stop at 19.1, and press "Six"                    | "The final of 2024. Suryakumar catches Miller, and India is at 96%. What if it had gone for six? 56%. My laptop has just played the rest of that over ten thousand times. This is not AI, it is counted." |
| 1:00 | Press "Play it out" and let it run                                            | "And this is one of those endings, in our own 3D stadium."                                                                                                                                                |
| 1:15 | Turn on flight mode on your phone for ten seconds, then turn it off           | "My phone has lost the network. It knows the last ball it had, so it now gets every missed ball, once and in order, and says what I missed."                                                              |
| 1:35 | On the phone, open Ask: "Which over had the most runs?", then "Who will win?" | "The AI only picks which question I mean. Our code counts in the database. For the second one the data has no answer, so it says so instead of guessing."                                                 |
| 1:50 | Tab 1 again. The ranking has moved                                            | "And here is which judge knows cricket best. You can also test us yourself: `/proof` runs our hardest promises against the live server, from your phone."                                                 |

If the ranking has not moved yet, wait for it: first the current over has to end, and then the predicted one. That takes up to half a minute.

**If nobody scans the code,** join with your own phone and one from a friend. The rest stays the same.

**To show a six at once:** log in as the admin at `/account` on another phone, go back to the match, and tap "6" below the scoreboard.

**With three more minutes, and a laptop**

- Open the match on the laptop, and change the camera from TV to Batter. Wait for a ball, and then take the Drone: "This is not a video. Every ball you see is a row in our database, drawn in 3D while it happens."
- Open `/highlights` and press play: "Eight balls that moved the match most, in slow motion, with their commentary. At the end is the player who added most to the win chance."
- Open Players and turn over a card: "These numbers are counted from the stored balls of the last matches. No AI writes them."
- On `/proof`, press "Send in 50 fans". It takes about half a minute: a browser lets them in one by one, and then they watch 5 balls. Meanwhile type "Kohli hits his third six in a row!" under "Be the AI".
- Open "T20 World Cup final 2024" in the list at the top: "Three of these matches are real, played again ball by ball. Our final scorecard is the published one, down to each bowler."
- Tap हिन्दी and "Listen": "Radio in two languages. Where the AI wrote the line, a program has checked every word."
- Lock phone A with alerts on, and tap "Wicket" on B.

**If the internet fails:** connect the phones and a laptop to one Wi-Fi network, such as the hotspot of a phone. On the laptop, start the app [as in production](../README.md#run-it-locally) and open `http://<address of the laptop>:3000` on the phones. We tried this: the match, login, predictions and Ask work. Alerts, voice and the installed app need HTTPS.

## Ten likely questions

**1. Why WebSockets and not polling?**
With 50 fans polling each second, that is 50 requests a second to learn mostly nothing, and balls would still be up to a second late. With a WebSocket, the server sends each ball once, when it happens.

**2. What if the server crashes in the middle of a ball?**
The ball, the score and the prediction points are in one transaction, so either all are saved or none. Fans are told only after it is saved. After a restart, the match continues from the database.

**3. What if two servers bowl at the same time?**
The match is locked, so the second one waits. Then it sees that a ball was just bowled and does nothing. A Redis lease normally makes sure that only one tries. The other one steps in when a ball is 0.3 seconds late, so if the first server dies, nobody waits for its lease to run out.

**4. What happens if Redis goes down?**
The match goes on. We froze Redis for 9 seconds with two servers running. The longest gap between balls was 2.5 seconds, and no ball was lost.

**5. Can someone make themselves an admin?**
No. Signup ignores any `role` that is sent and always creates a fan. The role is read from the database for every request, not from the token.

**6. Can a chat message trick the AI moderator?**
The local filter runs first, and the AI cannot overrule it. The message is given to the AI as data in JSON, and it must reply in a fixed format. Attempts like "ignore your rules" are also caught by the filter. No filter is perfect, so a real launch would also need reporting and human moderators.

**7. How do you know the scorecard is right?**
It is computed by one pure function, `applyBall`. The tests cover each extra and wicket type, and play 200 full matches to check that adding up all balls gives the stored score.

**8. Is the commentary really AI?**
Lines with the AI label are. Most are written ahead in batches and stored, because the match repeats four scripts and the free AI plan allows 500 requests a day. A line that fails the check three times, or comes when the budget is used up, is a template without the label.

**9. Why Postgres and not a document database?**
We rely on transactions, locks and a unique constraint. Together they give us numbering without gaps, fair locking and no double predictions.

**10. What would you do next?**
Connect a live scoring feed. A match already has a source of balls, and we have two kinds: a simulator and the record of a real match. A feed would be the third, and the engine, the hub and the app would stay the same. Then make the messages shorter, and add tools for chat moderators.

## Four more that a careful judge may ask

**Are these matches live?**
The demo match has real players, but it is a simulation that runs all the time, and the page says so. The other three are real, but they were played before, and the page says "Replay" with the date. A feed with every ball of a match in progress costs money, and Cricbuzz has no public API. Copying its pages would break its rules.

**Is the picture real, or just decoration?**
Real. The server stores a stroke and a direction with each ball. The path of the ball, the fielder who gets it, the rope and the stands all follow from that. Press any older ball in the list to see it again. The wagon wheel on the scorecard uses the same data. The record of a real match has no directions, so there the ground shows no path. A ring that spreads to the rope means a four.

**How do you know the win chance is honest?**
We checked it like a weather forecast: when it says 30%, it has to rain on 30 days out of 100. We compared what it said with how 4,000 simulated matches ended. The test is in [winChance.test.ts](../packages/shared/test/winChance.test.ts). For real matches we did the same with 551 internationals, and there it was too sure of itself: "80 to 90%" came true 71% of the time. `realWinChance()` corrects that with two numbers from older matches, and now it is 82%. [checkWinChance.ts](../scripts/checkWinChance.ts) repeats the test.

**What did you find when you tested your own claims?**
Eleven things that all tests had missed. Each one is fixed and has a test now:

- The next ball was starving when many fans predicted at once.
- One server died at 40,000 fans.
- The daily AI budget came back hours too late.
- Our own 50-fan test failed on slow networks. A browser opens only one connection to a server at a time, so the last fan got in after our time limit.
- The match loops for ever, but the disk is small. Our first limit, a week of balls, was still too much: the live disk was at 80% after five days. Now it is two days.
- Ask gave true facts to the wrong question. Asked for the over with the most runs, it named the best batter.
- A connection that hung without an answer was never given up. The app watched only connections that were open.
- On common phones the first line of commentary was below the edge of the screen, so हिन्दी seemed to do nothing. Our test asked whether the line was "visible", and to a browser test that only means that it exists.
- The win chance was too sure of itself in real matches.
- Our rules for Ask got 17 of 40 tricky questions wrong. They answered although they did not know every word of the question.
- When one server died just before a ball, the next ball came 4 seconds later, not 3. Our first test had killed it at a lucky moment.
