# Decisions

Choices made where the brief left room, and what each one costs.

## Tooling

- **TypeScript 6.0, not 7.** typescript-eslint supports TypeScript below 6.1 only. Type-aware linting mattered more than the newer compiler.
- **Node 22 LTS.** Vitest 5 needs 22.12 or later. Development, tests and the Docker image all use 22.
- **`packages/shared` has no build step.** It exports TypeScript source. Vite, Vitest, tsx and esbuild all read it directly, so there is nothing to keep in sync.
- **Playwright uses the installed Chrome** instead of downloading its own browser.

## Data model

- **One `balls` table is the source of truth.** The scorecard is a fold over it. The match row also stores a snapshot of that fold, so nobody replays an innings to read the score. A test plays 200 seeded matches and checks that both agree.
- **`seq` is contiguous.** It comes from `last_seq + 1` under a row lock, not from a database sequence, because a sequence leaves gaps when a transaction rolls back. Gap detection depends on this.
- **Balls are kept for two days** (`KEEP_DAYS`), and deleted when an innings ends, 5,000 at most each time. The scorecard does not need them, because the match row has it. At first it was a week, because a ball takes 364 bytes in a clean table and the sum fitted. On the live server the disk of 500 MB was at 80% after five days, and grew by 36 MB a day: rows are written again when their commentary arrives, and the player statistics and the log of Postgres need space too. It would have been full before the first ball was old enough to go. The steps are small because Postgres logs all that it deletes, so days of balls at once could fill the disk. On a copy with 336,000 balls the disk never grew while they went, and new balls used the free space. Nothing needs more than 50 matches back, which is about nine hours.
- **A ball does not wait for the disk** (`synchronous_commit`, in [locks.ts](../apps/server/src/db/locks.ts)). It is committed before anybody sees it, but Postgres writes it to the disk up to a second later. On the live server 5 of 1,564 gaps between balls were longer than 3 seconds, and one ball reached the fans 2.8 seconds late, because the shared disk sometimes stops. On a database whose disk stops for 2 seconds in every 20, 5 of 40 balls were later than 1 second. Now none is, and the slowest took 7 ms. The price: if Postgres itself crashes in that moment, the last ball or a prediction of that moment is lost. Predictions do the same, because a ball waits for the predictions before it. Accounts and chat still wait for the disk.
- **The check of the prepared commentary runs in steps of five balls.** Every 10 minutes the server looks whether each ball of each script has its line. In one go that took up to 2 seconds, in which the server did nothing else. In 2.5 hours on the live server, 5 of 3,591 gaps between balls were longer than 3 seconds, and all of them were at such a check. Now the longest pause is 8 ms.
- **A replay goes back 3,000 balls, which is about two hours.** Within that, a client gets exactly every ball after its `since`. A client that was away for longer, or that starts at 0, gets the match before this one and this one, from their first ball (`replayFrom()` in [matches.ts](../apps/server/src/services/matches.ts)). REST and WebSocket do the same. At first `since=0` returned a whole week. On the live server that was 168,000 balls after four days: 122 MB, 13 seconds for one client, and a gap of 3.6 s in the live match. The demo match never ends, so this would only have grown. Now it is 0.2 MB, and 50 clients that all start at 0 are live within a second. Older balls are still there, one match at a time, with `round=<n>`. They are all read by one shared reader, `BallHistory`, so many readers do not hold up the live match.
- **The next ball is computed from the state and the seed.** There is no stored list of scripted balls. If an admin forces a six, the script simply carries on from the new state.
- **A forced dismissal on a free hit becomes a run out,** since the engine rejects the others as illegal.
- **Each ball stores what the batter did and where the ball went.** The ground, the wagon wheel, the commentary and its check all read these two fields, so they cannot disagree. They come from a random stream of their own, so adding them changed no score. Balls from before that have none, and the app shows them without a path.

## Realtime

- **Plain `ws`, one shared JSON string per message.** Each ball is serialised once, and compression is off because the messages are small.
- **The bus may lose messages.** Redis pub/sub does not promise delivery, so the hub repairs gaps from Postgres. This is simpler than Redis Streams, and the database is needed for old balls anyway.
- **An instance delivers its own messages directly** and skips the copy that comes back from Redis. When Redis fails, fans on the instance that bowls see no difference.
- **When a ball is a quarter of a second late, the hub reads the database** four times a second until the bus is back. This costs very little and keeps every ball under a second.
- **`state` uses `lastSeq`, not `seq`,** so that only balls have a `seq`.
- **The crowd costs one message a second at most,** however many cards fans hold up. Each server adds up its own, and Redis carries the totals.
- **Reactions are added up twice.** Each server sends its own sum to the others once a second, and tells its fans the sum of all servers, also at most once a second. So a fan gets one message a second at most, with one server or with ten.
- **Reactions never get in the way of a ball.** They have no place in the queue of the balls, and they go out to 500 fans at a time, so a ball that comes meanwhile goes first. A fan who is catching up or has a slow connection goes without them. With 3,000 fans who send 15,000 reactions a second, one server with 1 CPU still brought every ball within 60 ms and used about a third of its CPU.
- **A server turns new sockets away above 25,000** (`MAX_SOCKETS`). With 512 MB of memory, one server held 30,000 fans, and at 40,000 the system killed it, which dropped everyone. The refused fan is told to try again, and the app does so with growing pauses.
- **The server measures its own delivery time** and shows it at `/api/status`, from the start of the database write until the last socket has the ball. A claim that anyone can check is worth more than one in a README.
- **`prediction_result` is one message per over, not one per fan.** Each browser decides its own predictions from the overs it has seen, with the same shared function the server uses. So the end of an over does not send every fan to the server at once, and an over that ended during a lost connection counts too. The database is still what counts.

## Ball timer

- **Advisory locks instead of row locks.** With `FOR SHARE` and `FOR UPDATE` on the match row, new predictions kept joining the shared lock in front of a waiting ball. With 40 fans predicting nonstop on Postgres, the ball waited up to 2.3 seconds. Advisory locks let nobody pass whoever is waiting, and the ball waited 5 ms at most.
- **The balls have database connections of their own,** one for each match. With one shared pool and a slowed-down database, 3,000 predictions at once made it queue for a connection, and it came 4.1 seconds after the last one. Now it is 2.6 seconds, where 2.5 is normal.
- **A ball every 2.5 seconds,** as in the brief. It was 2.2 at first, but then the camera could not follow a six into the stands and be back at the pitch in time. The limit is 3, so half a second is left for a slow database or a server that dies.
- **The schedule comes from the time of the last ball in the database,** not from a local timer. A restart or a takeover carries on at the right moment.
- **The Redis lease saves work; it is not what keeps balls correct.** The minimum gap is checked inside the locked transaction. If two instances both think they are the leader, one ball is still bowled. That is why a runner may carry on when Redis is down.
- **An instance without the lease bowls a ball that is 0.3 seconds late.** Before, it waited until the lease of a dead leader ran out. When we killed the leader just before a ball was due, that made a gap of 4.1 to 4.4 s. Now it is 2.5 s, in 5 of 5 tries. Our earlier drill had missed this, because it killed the leader at a lucky moment.
- **The lease lasts 2 seconds and the check is limited to 300 ms.** Freezing Redis for 9 s under two instances left a longest gap of 2.5 s.

## Accounts

- **The app never asks for a login.** The first prediction, message or question makes a guest account in the background, with a name that the fan can change. When its token runs out, the next tap makes a new one. The points of the old one stay with the old name. Sign-up, login and roles work as the brief asks, on a page of their own: `/account`.
- **Signup is lenient:** six characters for a password, and any email that a browser's email field accepts. argon2id and the failed-login limit do the protecting.
- **CORS is open.** The API uses bearer tokens and no cookies, so another website cannot act for a fan. It also lets browser-based API tools work.
- **argon2id through `@node-rs/argon2`,** which has prebuilt binaries.
- **The token is a 7-day JWT in localStorage.** The contract asks for bearer tokens. A script injected into the page could read it, so the app never renders raw HTML and sends a strict Content Security Policy. The role is not in the token: it is read from the database, so removing an admin takes effect at once.
- **Signups are limited to 500 per address in 10 minutes,** which leaves room for judges who create many users from one network.
- **Failed logins are limited per email and address (10) and per address (100)** in 10 minutes. The address comes from `X-Real-IP`, and only when `TRUST_PROXY` is on, because a client could forge it otherwise.
- **Database errors are logged without their parameters.** Drizzle puts them in the error message, and they can include a password hash.

## Predictions

- **Predictions share a lock on the match,** and the ball takes it alone. So fans can predict at the same time, but never during a ball.
- **The unique constraint decides duplicates,** not a check in code, so two requests at the same moment cannot both win.
- **Voided predictions do not count** on the leaderboard. A last tie is broken by the earlier prediction.

## AI

- **Demo commentary is generated by AI in batches and cached.** With a key set, the server sends the ball data of the coming matches to the model, 20 balls per call, and stores each line under a hash of its facts. When that ball comes up again, the stored line is shown. It is AI text written from ball data, but usually not written at that moment. One call per ball would be over 34,000 calls a day, far beyond a free tier. The 945 different balls of the scripts and the 763 of the real matches need about 90 for each language.
- **Balls outside the scripts** go to a small live queue of at most 5. When it is full, or when there is no key or budget, a template line is used.
- **Templates are never called AI.** The source is stored with each line, and the app labels only lines from `ai`.
- **The check is a list of allowed words, not of forbidden ones.** The first version looked for bad numbers, names and claims. We attacked it with 69 invented lines, and 46 got through, because nobody can list every lie. Now a line may use only words that claim nothing, words for what did happen on that ball, and its own names and numbers. All 69 are refused. The cost is that some good lines are lost: of 703 real lines written before the change, the first list accepted 387. Most of the others talked about other balls ("another", "again"), which the model cannot know.
- **The list has to allow a lively line too.** The first one also refused harmless words, such as "crack" or "watchful", so the model learned to write dull lines. We wrote 77 lively lines in both languages: it refused 64 of them. After adding the harmless words it refuses 23, and those do claim something we have no record of, such as a dive or a direct hit. The invented lines are all still refused.
- **The prompt shows examples, and each has to pass the check.** A test makes sure of that, so the prompt cannot teach the model something that we refuse later.
- **Each stored line belongs to a style.** After a change of the prompt, `STYLE` in `ballFacts.ts` goes up by one. Every line is then written again within the daily budget, and the old one is shown until then.
- **The model is told the allowed words, and why a line was refused.** Refused lines wait until they fill a batch, so one bad line does not cost a request of its own. After three failures a ball keeps its template, so hopeless ones cannot use up the budget. An answer that cannot be read at all is kept as well, as evidence for `/proof`.
- **Stored lines are checked again whenever they are used,** so a stricter rule needs no clean-up. Refused lines are kept too, and `/proof` shows them.
- **The match being played comes first, in both languages.** English for all four scripts used to come first. The day's budget then ended before a single Hindi line was written, and Hindi fans saw only templates. The app looks for gaps every 10 minutes.
- **A scripted ball never gets a live call.** A live call covers about 5 balls, and a call that fills the cache covers 20. The small ones had used up the 200 background requests of a day. A test now makes sure that they cost nothing.
- **Hindi is written, not translated.** It has its own prompt, word lists, templates and spelling of each name, and the same check. A translation of a checked line would be unchecked text.
- **Notes to the model are in English, also for Hindi lines.** Each ball comes with a note on how its line should begin. When the notes were in Hindi, the model read them out: "बल्लेबाज़ का नाम मिलर" means "batter's name Miller". A Hindi line may not hold Latin letters, so an English note cannot slip through. The check refuses the old wording too, so stored lines like that disappear at once.
- **The model never answers questions.** It chooses one of 24 functions, and only when the keyword router is unsure. The sentence is built in code from the result.
- **One of these functions is a form.** Nobody can write a function for every question a fan may think of. `count` has fields instead: what to count, by batter, bowler, pair, over or part of the ground, and for which player, side or overs. "Who hit the most sixes in the powerplay?" and "Where has Owen scored?" are two ways to fill it in.
- **A wrong answer is worse than a refusal.** We put 119 questions to our own first version. It never made up a number, but it gave true facts to the wrong question: asked for the over with the most runs, it named the best batter. So the router now reads the whole question, and it hands over to the model or refuses when something in it is unknown to us, such as a dropped catch or a player from another match.
- **The rules answer only when they know every word of the question.** One more word can turn it around: "Owen hit six sixes in one over. Which bowler cried?" used to get Owen's figures. So `KNOWN_WORDS` lists what the rules understand, and a question with any other word goes to the model. This also catches invented players without a list of names. Of 40 test questions, the rules before this change got 17 wrong.
- **Hinglish is turned into English before the rules run,** with a table of about 40 cricket words (`askHinglish.ts`). "Sabse zyada run kisne banaye?" then costs no AI request. Any other Hindi word goes to the model.
- **A false claim gets the real number.** "Owen scored a double century, right?" is answered with what Owen has scored. A claim about something that a scorecard does not show, such as a red card, is refused.
- **A second AI request overtakes one that hangs.** With the real model, 2 of 10 questions had no answer after 6 seconds, although most take 1 to 2. Now a second request starts after half of the time, and the first answer wins. It costs one more request in the slow cases. Commentary does not do this, because nobody waits for it, and with a second provider there is no need.
- **When the model gives no answer, Ask says that it could not work the question out.** It used to say that the match data has no answer, which may be wrong.
- **The local chat filter always runs first.** The model can block a message that the filter allowed, but cannot allow one that the filter blocked.
- **So the filter blocks only what is never cricket talk.** It used to stop "that ball beat him", "we will beat you" and "catch chod diya" (he dropped it), and nobody could overrule that. Those now go to the AI, which gets the difference right. In a test with 132 new messages, the old filter missed 21 of 56 abusive ones and stopped 15 of 76 harmless ones. The new one gets all of them right, and it stops none of 1,715 lines of our own commentary.
- **Disguises are undone before the check:** other alphabets ("fuсk" with a Russian "с"), split words, stars, numbers for letters, and invisible characters. Abuse in Hindi script is caught without AI too.
- **A chat message waits at most 1.5 s for the AI,** not the 2.5 s in the brief. Five slow checks in a row could take 12.5 s, and then the sixth message would fall outside the 10-second window and get through. When the AI answers late, the message is already out, and it is taken down again if the AI rejects it.
- **AI verdicts are remembered** by message, ignoring case, spacing and small numbers. "SIX!!!" from a thousand fans costs one request.
- **Every ball gets a line at once.** If no AI line is stored for it, a template goes out first and an AI line replaces it when it has passed the checks. Innings summaries work the same way.
- **Models are chosen from the provider's own list** at run time, because model names go out of date. `GEMINI_MODEL` and `GROQ_MODEL` override the choice.
- **Each AI provider has a quota that covers every request to it** (`AiQuota` in `ai/quota.ts`). For Gemini it is 12 a minute and 450 a day. Its free tier allows 15 and 500, so there is some room to spare. Redis enforces it for all instances. Postgres keeps a second daily count, which survives a restart or an emptied Redis.
- **Groq takes over when Gemini fails or is at its limit.** One shared quota used to stop both at the same time, so Groq never helped on a busy day. Now a provider at its limit is skipped like one that is down. Groq's free plan allows only 10 requests a minute and 100 a day, so it gets 8 and 90, and 60 of those are for fans. A request that is too large for Groq (413) is not held against it, since a chat message is much shorter. Without `GROQ_API_KEY` the rules and the local filter take over, as before.
- **250 of the 450 daily requests are reserved for moderation and Ask,** because a fan is waiting for those. Commentary and summaries can use at most 200 a day and 6 a minute.
- **The day starts at midnight Pacific time,** when Gemini's does. The count in Redis first covered any 24 hours, which sounded safer, but then the app kept waiting for hours after its quota was back.
- **Local and live share one Gemini quota but not one counter,** since they use different databases. So local development gets `AI_DAILY_BUDGET=20` and no warming, and the total stays under 500.
- **The model is Gemini 3.5 Flash-Lite,** or 3.1 Flash-Lite if that is not available. The larger Flash models allow only 20 free requests a day.

## Real matches

- **The demo match has real players and simulated balls, and three real matches run beside it.** The teams were invented at first. The owner wanted names that fans know, and the brief does not ask for invented ones. The players come from the T20 squads that were named in November (Australia) and December 2026 (India). The first page, wicket alerts, share cards and Ask all say that the match is simulated, so nobody takes it for news. We use names, but no logos and no photos.
- **Balls with the old teams stay in the database.** `RETIRED_TEAMS` still knows their names, so no history had to be deleted and the match in progress could end normally.
- **They are replays, and they say so.** A feed of each ball while a match is being played costs money, and Cricbuzz has no public API. So these matches were played before, and the app plays them again. Each one shows its event and its date, and an alert begins with "Replay", so that nobody takes an old wicket for news.
- **The data is from Cricsheet,** under the Open Data Commons Attribution License, and the app gives credit. `scripts/importMatch.ts` turns a file from there into a short record that reads like a scorer's book: the bowler of each over, its balls, and who got out.
- **The record leaves out what the engine can work out,** such as who is on strike. The import compares each ball with the original and stops at the first difference. A test compares the final scorecards with the published ones: every batter, every bowler and the result.
- **Not every match fits.** Of 3,697 men's T20 internationals on Cricsheet, 2,853 follow the rules that our engine knows. The import refuses the others, for example when a batter retired hurt.
- **A match has a source of balls** (`ballSources.ts`) that knows the first state and the next ball after any state. The simulator is one and a record is another. A live feed would be a third. The engine, the hub, the AI and the app do not know the difference.
- **What the record does not have, we do not make up.** It does not say where a ball went. So the ground shows the ball only up to the bat, Ask says that it does not know, and the commentary leaves it out. A four is a ring that spreads to the rope, and a six goes over it. That is all we know for sure.
- **An admin cannot choose the balls of a real match,** because then it would not be the real one.
- **Each real match has a pace of its own,** a little over 5 seconds a ball. With the same pace, all scores in the list would jump at the same moment. When it is over, the result and the final scorecard stay for 30 seconds before the replay starts again. The demo match never rests, because the brief wants a ball every 3 seconds.
- **All scores travel together, every 5 seconds.** Each server reads them once for all of its fans. The match that a fan watches still arrives ball by ball, and its card in the list uses the same live score as the scoreboard.
- **Each match has a page of its own, and a link loads it in full.** So everything the page keeps in memory belongs to one match, a link can be shared, and the back button works. The files come from the phone itself, so this is fast.
- **A replay does not tell its own result.** The demo match shows the summary of the last match while the next one starts. In a replay that would give the end away, so there it waits.
- **The first team of a match is gold and the second blue.** Real team colours are often too alike, or too dark for our background. In the real matches India comes second, so that India is blue.
- **Alerts are switched on for each match.** A browser has only one subscription for the whole site, so the app remembers which matches it is for, and gives it up with the last one.

## Win chance

- **It is calculated, not written by AI.** The simulator's odds are known, so the chance to win from any score can be worked out backwards from the last ball. It takes about 20 ms once, and then it is a table lookup.
- **It was checked like a weather forecast.** Over 4,000 simulated matches, sides that it gave 25% won 26% of the time, and 75% won 76%. The largest difference was about 5 points, near 15%.
- **A real match gets a more careful estimate.** We asked for the chance after every over of 551 T20 internationals since 2020. Sides that got 80 to 90% won only 71% of the time. Our odds know nothing about the pitch, and before the chase nobody knows how good a total is. So the estimate counts about half before the chase, and more with every ball of it. The two numbers for this come from the 508 matches before 2020. On the newer matches, the average distance between the estimate and what came true fell from 5.9 to 2.8 points, and "80 to 90%" came true 82% of the time. `scripts/checkWinChance.ts` repeats the test with the files from Cricsheet.
- **Ask still refuses to predict a winner.** The brief wants answers from the match data only, and a forecast is not in it.

## Web app

- **The flat ground is plain SVG with the browser's own animations,** without a library. Where every player stands and how the ball flies is computed in `lib/ground.ts`, which has no browser code and is easy to test. People who asked their device for less motion get a still picture of how the ball ended.
- **Radio uses the voice of the device and a crowd made of filtered noise.** There are no audio files to load. It starts only when someone presses Listen.
- **Team colours were tested for colour blindness** with a script, and every chart also has text or a table.
- **A phone held sideways has its own layout.** The ground stands beside the tabs, as on a big screen. Below the scoreboard, less than half of it could be seen.
- **The last ball stands in words above the ground.** Each ball had its Hindi line, and still Hindi seemed broken. Inside the browser of a common phone the list began below the edge of the screen, so a tap on हिन्दी changed nothing that a fan could see. Now the score, the line, the ground and the cards share one screen, and the ground gives way when it is short. The card "You missed 4 balls" had the same problem and stands at the top now.
- **On phones the connection status stands under the name.** "Reconnecting" did not fit beside it, and that is the word a fan most needs to read at that moment.
- **`/proof` is loaded only when it is opened,** so it costs other visitors nothing.
- **The 50 test fans on `/proof` come in one by one.** By the WebSocket standard, a browser may open only one connection to a server at a time. With 90 ms of latency, fan 50 got in after 18 seconds, and the first version of the test gave up after 15. So the page now shows them arriving and waits up to a minute. `npm run loadtest` opens all 50 at once, because Node has no such rule.
- **A small store instead of a state library.** `lib/store.ts` is about 30 lines on top of React's `useSyncExternalStore`.
- **The feed keeps the newest 120 balls** instead of using a virtual list.
- **After 10 minutes away, the app loads the latest balls again** instead of replaying hundreds.
- **"You missed 4 balls" also works when the app was opened offline.** It then counts from the saved scorecard, which is the last thing the fan has seen.
- **Each reason why speech fails has its own message.** Without Dictation, an iPhone refuses speech altogether, and "not heard clearly" would send a fan round in circles.
- **When a network blocks WebSockets, the balls come over HTTP.** After three sockets that did not open, each new attempt first asks for the balls after the last one it has, and the status says "Delayed". This happens inside the normal retries with their random pauses, not on a timer of its own. Otherwise thousands of phones would flood a server that is just coming back.
- **Wickets and sixes stand between the chat messages.** The browser adds them from the balls that it already has. So they cost no request, they are never stored as messages, and no fan can fake one.
- **The chat shows the last two hours.** The match starts again every ten minutes or so, and nobody can follow talk about one that is long over. Older messages stay in the database.
- **Alerts belong to a match.** A browser has one push address, and the database has one row for each match that it wants to hear about.
- **On an iPhone, the Alerts button explains how to install the app.** Apple allows web alerts only for apps on the Home Screen. In Safari the button used to be missing, and that looked like a fault of ours.
- **Alerts need no account,** because watching needs none. The server only accepts addresses of known browser push services, so it cannot be used to send requests elsewhere.

## Look and 3D stadium

- **The theme is a match that starts at sunset and ends under floodlights.** The owner found the green design too plain and asked for one that people remember. Green is now only the grass, and the scoreboard wears the colour of the side that bats.
- **The stadium uses three.js, although we wanted no heavy libraries.** Writing WebGL by hand would be more code than anyone could explain in a walkthrough. The effects still use no library. The 3D part is a file of its own, which is loaded after the score and is not part of the offline app.
- **The score is on folding plates, as on the old boards at the ground.** Only the plates whose digit changes fold. The new score is in the page at once for screen readers, and with reduced motion the plates change without folding.
- **The stadium has no downloaded models or pictures.** Stands, players, crowd and sky are shapes and short shaders in `stadium/`.
- **The flat ground stayed.** Devices without a graphics chip, without WebGL or with reduced motion get it. When frames come too slowly, the stadium first draws fewer pixels, and then gives way to the flat ground. A fan can also choose it.
- **Both grounds use the same positions** from `lib/ground.ts`, so they can never disagree about where a ball went.
- **The bat pointer is only for a mouse,** and it goes away with the "Match effects" switch. Fields where you type keep the normal pointer.
- **The season is counted, not stored.** One query adds up the balls of the last 50 finished matches, and the answer is kept until the next match ends. Tests compare it with the scorecards.
- **Player cards have a shirt and a number, not a face.** We have no right to photos of the players.
- **Real scores come from a data provider with a free key.** The free plan allows 100 requests a day, so the server asks at most every 16 minutes, and only when a fan looks. Without a key the button is hidden, because an empty list would look broken.

## Match effects

- **One manager holds every rule** (`effects/manager.ts`): which event gets an effect, how big it is, and when it is left out. An effect itself is only a duration and a function that draws one moment. So it can be tested without a browser, and we wrote no animation library.
- **One canvas lies over the page.** It lets every tap through, screen readers skip it, and it is hidden while nothing plays. Two pixels per point are enough for it, also on phones that have three. On a CPU slowed down 6 times it still drew 60 frames per second.
- **The feed says what is live.** `MatchFeed.onLive` tells only what happens right now. Replayed balls, the page load and the slow HTTP mode never reach the effects.
- **The score comes first.** An effect starts when the bat meets the ball on the ground, 0.4 seconds after the score has changed, and it is over before the next ball.
- **On the tabs where fans read and type, only the glass of the scoreboard breaks.** It is in view on every tab, and nothing there can be tapped.
- **A six is stored with one of eight directions.** It comes from random numbers of its own, so no result and no stored commentary changed. It always lies next to the zone that the commentary names. No scripted six goes to third man, because no scripted stroke hits one there. Older balls and the real matches have no direction and count as straight.
- **The stumps are cut into their pieces before the ball hits.** The pieces fit together exactly, so they stand there like whole stumps and only have to let go. Cracks and splinters come from the number of the ball, so every fan sees the same ones.
- **The card of a prediction comes after the last ball,** not over it. A six or a wicket on that ball is shown first. The card says what the fan had called, turns over, and says the runs, the band, the points and the new rank, all in under 2 seconds. The small one turns over in the scoreboard, on the line of the over that it is about.
- **Only an exact call gets confetti.** Three points get a white card, and a miss gets a dark one.
- **The rows of the leaderboard glide to their new places,** and the fan's own row stays on top and shows how many places it has moved. The page keeps the leaderboard from before the over, so the server sends nothing extra.
- **A result is said once** to screen readers, in a live region of its own. That does not depend on the effects setting, and neither does the list of predictions.
- **A phone vibrates only when it can and may.** iPhones have no vibration for web pages, and other browsers allow it only after the first tap.
- **At most 25 emojis float at once,** and 8 on the tabs where fans type. A bigger crowd keeps its mix: with nine flames for each broken heart, about nine in ten emojis are flames. My own tap floats at once, and is taken off the next total so that it is not shown twice.
- **The noise meter compares the reactions of a second with the number of fans,** so ten fans can be as loud as ten thousand.
- **The clap moved from the cards to the reactions,** because one row cannot hold two. The server still takes the old card.
- **Nothing blinks.** The boards around the ground used to blink four times in 0.7 seconds. Now they light up once, because fast blinking can hurt people with photosensitive epilepsy.

## Deployment

- **`.railway/railway.ts`, not `railway.json`.** Railway has deprecated `railway.json`, and new services cannot use it.
- **`railway` is not a dependency.** The live project was set up in the browser, and the config file is optional. It was type-checked against version 3.26.0 but has not been applied to a real project.
- **Railway Trial only.** One project, `krikbuzz-live`, with a web service, Postgres and Redis, one replica each, in Singapore, with about 0.5 GB of memory per service. The web service never sleeps. The plan is never upgraded, and no payment method is added, without the owner doing it.
- **CI runs the same commands as a developer,** plus the server tests on real Postgres and Redis. The steps were first run in a Linux container with 2 CPUs, like the ones GitHub offers.
- **The demo script takes 2 minutes and two phones.** The first plan asked for 3 minutes. The owner changed that on 23 December.

## Real cricket

- **Two sources, each for what it does best.** Cricsheet is open data without a limit, but a day or two behind. It gives statistics, rankings and old scorecards. CricketData is close to live, but its free plan allows 100 requests a day. It gives scores, fixtures and points tables.
- **The daily limit is spread over the day.** The server asks only when a fan looks, stores every answer in the database, and works out how long to wait from what is left. The provider reports its own count, and the higher count is used. A match page asks only for a match that a list has shown, so nobody can spend the requests on invented addresses.
- **Import in small steps.** Files are unzipped as a stream, 32 KB at a time, with a pause after each step. With 6,360 made-up matches it took 20 seconds, delayed the server by at most 56 ms while four matches were running, and used 47 MB of the database.
- **Our own form rankings.** The rankings of the ICC are not open data, so we do not copy them. Teams use Elo, and the smaller nations start 300 points lower, because they mostly play each other. Players use recent runs or wickets, weighted by pace, by the strength of the opponent and by age. The page explains the formula and links to the ICC.
- **Players are matched by the identifier of Cricsheet, never by name.** Scorecards from CricketData have no such identifier, so their names are not links.
- **No official badges or photos.** Teams have a badge that we draw, with a colour made from the name.
- **Known gaps:** Cricsheet leaves out most matches of Afghanistan, so some totals are below the official ones and the player page says so. For example, the 122 of Virat Kohli is missing. It also lists players with initials, such as "V Kohli". The search accepts "virat kohli" by the surname and the first letter.

## Watching

- **We never relay a broadcast.** The live pictures of a match belong to its broadcaster. A match page shows YouTube's own player when an admin has added an official stream, and otherwise links to the services that hold rights in India. The server asks YouTube for the title and the channel, and refuses a video that may not be shown on other pages. Nothing is loaded from YouTube before a fan presses play.
- **The full screen is the page, not an element,** so the match effects still lie over it. An iPhone has no full screen for pages, so there the page turns the picture by a quarter itself.
- **"9D" is what a phone can really do:** turn it to look around, the sound of the crowd, and a knock when the bat meets the ball. "VR" draws one picture for each eye, for a headset that holds a phone. Both keep to one seat, because a camera that moves by itself makes people sick, and VR has no shaking picture.
- **Controls that a fan needs once are in a menu:** effects, alerts and logging out. The ground keeps the sound, the camera and the full screen.

## Commentary and Ask

- **True is not enough.** Many AI lines were correct and dull, such as "plays a miss" or "bowls, plays and results in a dot ball". The check now also refuses what reads like a report. It works on stored lines too, so a template takes their place at once, until the model has written a better one.
- **Ask reads real matches only where the match has no answer,** or where the question names a league or a career. The rules find the league, the player and the thing, the model may only choose a function, and every number is counted in the database. Players of the demo match are made up, so a question with one of their names is never answered with a real person.

## A stadium that looks real

- **Everything is still made by code.** There is no model or photo to download, so nothing needs a licence, and the scene stays small. A player is one skin over 14 bones, about 1,500 points, and one drawing step.
- **Poses say where the hands and feet are.** Knees and elbows follow from that. So the same body can bat, bowl, crouch and run, and both hands stay on the bat.
- **The camera follows the ball, 95 ms ahead of it.** In our measurement the ball stayed in the picture for all directions and all kinds of shots. The flat ground does the same.
- **The score waits for the ball, for 900 ms at most.** Otherwise the board gives a wicket away before the ball is bowled. The brief asks for every ball within a second, so a long six is on the board while it still flies. With reduced motion, or in a tab that is not visible, nothing waits.
- **A real match has no record of where the ball went,** so we draw a path that fits the runs, always the same one for the same ball, and say so under the ground. The wagon wheel only uses what is recorded.
- **Players are close to their real size.** They were more than twice as big before, which is what made the ground look like a toy. The main camera uses a long lens instead, as television does.
- **On a slow phone the shadows go first,** then the sharpness, and the drawn ground takes over last. Each player keeps a soft dark patch under the feet.
- **The stumps fly only when they are hit:** bowled, stumped or run out. Over the 3D ground the match effects show the word alone.

## What if, highlights and rooms

- **The device does the counting for "What if?".** The server sends the balls once. After that every change is instant, and a hall full of people who try it costs the server nothing.
- **The number is the same as in the win meter.** Two chances for the same moment would make both look wrong, so the ten thousand endings get the same correction as the meter.
- **Imagined balls are marked, and so are drawn paths.** The record of a real match does not say where the ball went. These pages draw a path that fits the result, and say so. For three famous balls we used the direction that the reports of the match give.
- **"Our player of the match" is a count, and says so.** It adds up how much each ball moved the win chance. It can differ from the official award: for the final of 2024 it finds Arshdeep, while the award went to Kohli.
- **Rooms are for the demo match only.** Everybody can look up how a real match ended.
- **Guests are real accounts with an unknown password.** So there is one path for predictions, chat limits and moderation, and none of them needed an exception.
- **The big screen asks every two seconds instead of getting its own messages.** A ranking changes once an over, and the match stays free of anything that only a few pages need.
