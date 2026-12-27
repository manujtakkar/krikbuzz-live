# API

The base address is wherever the server runs, such as `http://localhost:3000`. Requests and responses are JSON. Fields may be added, but the ones here will not be renamed or removed.

## Conventions

- **Any website may call the API** (CORS is open). Fans are identified only by the token in the header, never by a cookie.
- **Login.** Send `Authorization: Bearer <token>`. Tokens last 7 days, and those of guests 60.
- **Match id.** The demo match is `demo`. `GET /api/matches` lists the others.
- **`seq`** is the number of a ball within its match. It has no gaps and never resets, not even between innings, rounds or restarts.
- **`round`** counts playthroughs of the match. Every match starts again after its last ball, and that is a new round.
- **`over` is 1-based everywhere.** The first over is `1` and the last is `20`.
- **`ballInOver`** is the legal ball being attempted, 1 to 6. A wide or no-ball does not use it up, so the next ball has the same value.
- **`ballNumber`** and **`overs`** use the usual cricket form, where `"12.3"` means 12 complete overs and 3 balls.
- **`ts`** is in epoch milliseconds, on the server's clock.

### Errors

```json
{ "error": { "code": "already_predicted", "message": "You have already predicted this over." } }
```

| Status | `code`                         | When                                                       |
| ------ | ------------------------------ | ---------------------------------------------------------- |
| 400    | `invalid_input`                | A field is missing or wrong. The message names it          |
| 400    | `invalid_request`              | The request could not be read, such as malformed JSON      |
| 401    | `unauthorized`                 | No token, or a bad or expired one                          |
| 401    | `invalid_credentials`          | Wrong email or password. The message is the same for both  |
| 403    | `forbidden`                    | The account is not an admin                                |
| 404    | `match_not_found`, `not_found` | Unknown match or address                                   |
| 404    | `ball_not_found`               | That ball has not been bowled                              |
| 409    | `email_taken`                  | The email already has an account                           |
| 409    | `already_predicted`            | A second prediction for the same over                      |
| 409    | `over_locked`                  | The over has started or passed                             |
| 422    | `message_blocked`              | Chat moderation blocked the message                        |
| 429    | `rate_limited`                 | Too many requests. `Retry-After` gives the seconds to wait |
| 500    | `internal_error`               | A fault on the server                                      |

A body over 32 KB gets 413, and a body that is not JSON gets 415, both with the code `invalid_request`.

## Public endpoints

### `GET /api/health`

```json
{ "status": "ok" }
```

### `GET /api/status`

Live numbers about the server that answers, so that nobody has to believe our claims. The page `/proof` uses it.

```json
{
  "instance": "a4911f21",
  "now": 1797975265389,
  "uptimeSeconds": 301,
  "memoryMb": 127,
  "lastBall": { "seq": 2616, "agoMs": 1006 },
  "sockets": 1,
  "watching": 1,
  "delivery": { "balls": 114, "medianMs": 13, "p95Ms": 87, "maxMs": 164 },
  "ai": {
    "requestsToday": 207,
    "dailyLimit": 450,
    "reservedForFans": 250,
    "accepted": 788,
    "refused": 0,
    "latest": []
  }
}
```

- `sockets` counts the connections on this server, for all matches.
- `lastBall`, `watching` and `delivery` are about the demo match. `watching` counts its fans over all servers.
- `delivery` covers the last 200 balls with at least one fan connected: the time from the start of the database write until the ball was handed to every socket on this server.
- `ai.latest` holds the newest AI lines that the check refused, each with the reason: `{ "id", "purpose", "text", "problem", "about" }`.

### `GET /api/matches`

```json
{
  "matches": [
    {
      "id": "demo",
      "title": "Floodlit T20: Australia v India",
      "status": "live",
      "record": null,
      "round": 1,
      "lastSeq": 26,
      "teams": [
        { "id": "aus", "name": "Australia", "code": "AUS" },
        { "id": "ind", "name": "India", "code": "IND" }
      ],
      "battingFirst": "aus",
      "bowlingFirst": "ind",
      "currentInnings": 1,
      "target": null,
      "result": null,
      "score": [{ "innings": 1, "teamId": "aus", "runs": 29, "wickets": 2, "overs": "4.1" }]
    }
  ]
}
```

The demo match comes first. `record` is set for a real match, which was played before and is played again here ball by ball. It says when and where: `{ "event": "T20 World Cup final", "date": "2024-06-29", "place": "Bridgetown" }`.

### `GET /api/matches/:id`

Returns `{ "match": {...}, "snapshot": {...} }`. `match` has the shape above. `snapshot` is the same as the WebSocket [`state`](#state) message.

### `GET /api/matches/:id/balls?since=<seq>`

Returns every ball after `since`, oldest first. A `since` that is not a whole number gets 400.

| Query                         | What you get                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `since=<n>`                   | Every ball after `n`, if it is among the last 3,000 (about two hours)                      |
| `since=0`, or nothing         | The match before this one and this one, from their first ball. An older `n` gives the same |
| `last=<1-200>`                | The newest balls only                                                                      |
| `round=<n>`, `innings=<1\|2>` | One whole match, or one innings of it                                                      |

Balls are stored for two days (`KEEP_DAYS`), which is about 69,000 for the demo match. With `round`, each match can still be read. The WebSocket follows the same rule. The answer is sent in chunks while it is read, so it can be long without holding up the live feed.

The history is sent with gzip when the client accepts it.

```json
{
  "balls": [
    {
      "type": "ball",
      "seq": 1,
      "matchId": "demo",
      "round": 1,
      "innings": 1,
      "over": 1,
      "ballInOver": 1,
      "ballNumber": "0.1",
      "ts": 1797964230416,
      "battingTeamId": "aus",
      "strikerId": "aus-1",
      "nonStrikerId": "aus-2",
      "bowlerId": "ind-10",
      "batter": "Jake Fraser-McGurk",
      "nonStriker": "Mitchell Marsh",
      "bowler": "Prince Yadav",
      "batRuns": 4,
      "boundary": 4,
      "extraType": null,
      "extraRuns": 0,
      "runs": 4,
      "freeHit": false,
      "label": "4",
      "wicket": null,
      "playerOut": null,
      "fielder": null,
      "shot": { "stroke": "drive", "zone": "cover" },
      "score": { "runs": 4, "wickets": 0, "legalBalls": 1, "overs": "0.1" },
      "commentary": "FOUR! Fraser-McGurk drives Prince through cover.",
      "commentarySource": "template",
      "commentaryHi": "चौका! तालेकर का कवर की ओर शानदार ड्राइव।",
      "commentaryHiSource": "template"
    }
  ]
}
```

- `extraType` is `"wide"`, `"noball"`, `"bye"`, `"legbye"` or `null`.
- `wicket` is `null` or `{ "kind", "playerOutId", "fielderId" }`. `kind` is `"bowled"`, `"caught"`, `"lbw"`, `"stumped"` or `"runout"`.
- `shot` is what the batter did and where the ball went. `stroke` is `"drive"`, `"cut"`, `"pull"`, `"flick"`, `"sweep"`, `"glance"`, `"loft"`, `"edge"`, `"block"` or `"miss"`. `zone` is `"fine leg"`, `"square leg"`, `"midwicket"`, `"long on"`, `"long off"`, `"cover"`, `"point"`, `"third man"`, or `null` when the ball did not go anywhere. `shot` is `null` for a wide, for balls that were stored before strokes were recorded, and for every ball of a real match, because its public record does not say where the balls went.
- `direction` is only there for a six: `"straight"`, `"long-off"`, `"cover"`, `"point"`, `"third man"`, `"fine leg"`, `"square leg"` or `"long-on"`. The app breaks the glass on that side of the screen. When a six has no `direction`, nobody recorded it, and it counts as `"straight"`.
- `score` is the innings score after the ball.
- `commentary` is `null` for the moment before the first line is written. A template line may later be replaced by an AI line.
- `commentarySource` is `"ai"` or `"template"`.
- `commentaryHi` and `commentaryHiSource` are the same in Hindi.

### `POST /api/matches/:id/balls/:seq/check`

Play the AI: send a line about a real ball, and get the verdict of the check that every AI line must pass. Nothing is stored. Lines in Devanagari are checked as Hindi. The limit is 60 a minute.

```json
{ "text": "Fraser-McGurk moves to 54 with that boundary." }
```

Returns **200**:

```json
{
  "ok": false,
  "problem": "\"moves to 54\" is not true of this ball",
  "language": "en",
  "facts": { "batter": "Jake Fraser-McGurk", "bowler": "Prince Yadav", "runs": 4 }
}
```

`problem` is `null` when the line is fine. `facts` is everything that the model is told about the ball, shortened here.

### `GET /api/matches/:id/leaderboard`

Returns the top 50. `correct` counts exact predictions. Ties go to more correct predictions, then to whoever reached the score first.

```json
{ "leaderboard": [{ "rank": 1, "userId": "a787ce79-…", "name": "Asha", "points": 13, "correct": 1 }] }
```

### `GET /api/matches/:id/chat?limit=<1-100>`

Returns `{ "messages": [...] }` with the newest messages of the last two hours, 50 by default. Each has the shape of the WebSocket [`chat`](#chat) message.

### `GET /api/matches/:id/summaries`

Returns `{ "summaries": [...] }`. Each has the shape of the WebSocket [`innings_summary`](#innings_summary) message.

### `GET /api/matches/:id/season`

What every player and team did over the last 50 finished matches, counted from the stored balls. A replay of a real match has no season: `matches` is 0 and both lists are empty.

```json
{
  "matches": 33,
  "players": [
    {
      "playerId": "aus-1",
      "teamId": "aus",
      "batting": {
        "innings": 33,
        "runs": 456,
        "balls": 401,
        "fours": 48,
        "sixes": 12,
        "outs": 31,
        "highest": 41
      },
      "bowling": { "innings": 0, "legalBalls": 0, "runs": 0, "wickets": 0, "mostWickets": 0 }
    }
  ],
  "table": [
    {
      "teamId": "ind",
      "played": 33,
      "won": 19,
      "lost": 14,
      "tied": 0,
      "points": 38,
      "netRunRate": 0.15,
      "form": ["W", "L", "W"]
    }
  ]
}
```

`table` has the best team first. `form` has up to five results, oldest first.

### `GET /api/matches/:id/film?round=<n>`

Every ball of one match, with commentary, as `{ "matchId", "battingFirstTeamId", "balls": [...] }`. A real match always comes whole. For the demo match it is the newest one that has ended, and with `round` that round as far as it has been played.

### Rooms

| Endpoint                      | Purpose                                                                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/matches/:id/rooms` | Opens a room. Returns **201** with `{ "room" }`. At most 30 in 10 minutes from one address                                                                      |
| `GET /api/rooms/:code`        | `{ "room": { "code", "matchId", "ranking", "next": { "innings", "over", "called" } } }`. `called` has the ids of those who have predicted, never what they said |
| `POST /api/rooms/:code/join`  | With a token, that fan joins. Without one, takes `{ "name" }` of up to 20 characters and returns **201** with `{ "room", "session" }` for a new guest           |

An unknown code gets 404 `room_not_found`, a rude name 422 `name_blocked`, and a room with 200 members 409 `room_full`.

### Real cricket

All of these are public. An unknown id gives 404.

| Endpoint                                               | Answer                                                                                                                                                                                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/world`                                       | `{ isConnected, updatedAt, matches }`: live matches, results of the last four days and fixtures. Without a `CRICKET_API_KEY`, `isConnected` is `false` and the list is empty                                                                    |
| `GET /api/world/matches/:id`                           | `{ match, video, toss, innings, missing, updatedAt }`. `video` is an official stream on YouTube, `{ youtubeId, title, channel }`, or `null`. `missing` says why there is no scorecard: `not-started`, `not-offered` or `try-later`, else `null` |
| `PUT /api/world/matches/:id/video`                     | Admin only. `{ "url": "<link to YouTube>" }` sets the stream, and `{ "url": null }` removes it. 409 when its owner does not allow other pages to show it                                                                                        |
| `GET /api/world/series/:id`                            | `{ id, name, matches, table, updatedAt }`. `table` is empty when the provider has none                                                                                                                                                          |
| `GET /api/stats`                                       | `{ isReady, updatedAt, competitions }`. `isReady` is `false` until the first files are read                                                                                                                                                     |
| `GET /api/stats/rankings/:competition`                 | `teams`, `batters`, `bowlers` and `allRounders`, up to 20 each. These are our own form rankings, not those of the ICC                                                                                                                           |
| `GET /api/stats/competitions/:competition?season=2026` | Seasons, leaders and the latest results. Without `season`, all time                                                                                                                                                                             |
| `GET /api/stats/players/:id`                           | Records by competition, and the last 12 matches                                                                                                                                                                                                 |
| `GET /api/stats/teams/:id`                             | Results, top players and the record against other teams                                                                                                                                                                                         |
| `GET /api/stats/games/:id`                             | The full scorecard of a match from the archive                                                                                                                                                                                                  |
| `GET /api/stats/search?q=kohli`                        | Up to 20 players and 8 teams                                                                                                                                                                                                                    |

The competitions are `t20i-men`, `odi-men`, `ipl`, `t20i-women`, `odi-women` and `wpl`. One address can open 40 match and series pages in 10 minutes, and 240 statistics pages a minute.

## Accounts

### `POST /api/auth/signup`

```json
{ "email": "asha@example.com", "password": "at-least-6-characters", "name": "Asha" }
```

Returns **201**:

```json
{
  "token": "eyJ…",
  "user": { "id": "074dae9c-…", "email": "asha@example.com", "name": "Asha", "role": "fan" }
}
```

New accounts are always fans. A `role` in the body is ignored.

### `POST /api/auth/login`

Takes `{ "email", "password" }` and returns **200** with the same body as signup. After 10 failures in 10 minutes for one email from one address, it returns 429.

### `POST /api/auth/guest`

What the app uses, so that no fan ever has to log in. Takes `{ "name"? }` of up to 20 characters, and returns **201** with the same body as signup. Without a name the fan gets one, such as "Googly 417". A guest is always a fan. The token lasts 60 days.

### `GET /api/me`

Token required. Returns `{ "user": {...} }`. `PATCH` with `{ "name" }` changes the name that others see: up to 20 characters, and 422 `name_blocked` for a rude one.

## Fan endpoints (token required)

### `POST /api/matches/:id/predictions`

```json
{ "innings": 1, "over": 6, "bucket": "6-10" }
```

`bucket` is `"0-5"`, `"6-10"` or `"11+"`, and counts all runs in the over, extras included. The over must not have started, and must be in the current or next innings of this round. Returns **201**:

```json
{
  "prediction": {
    "id": "caed7743-…",
    "round": 1,
    "innings": 1,
    "over": 6,
    "bucket": "6-10",
    "status": "pending",
    "points": null,
    "actualRuns": null,
    "createdAt": "2026-12-22T18:41:40.600Z"
  }
}
```

An exact bucket scores 10, a neighbouring bucket 3, anything else 0. `status` becomes `"settled"` when the over ends, or `"void"` if the over is never bowled.

### `GET /api/matches/:id/predictions/me`

Returns `{ "predictions": [...] }` with your newest 50.

### `POST /api/matches/:id/chat`

Takes `{ "text": "What a shot!" }`, 1 to 300 characters after trimming. Returns **201** with `{ "message": {...} }`. The limit is 5 messages in 10 seconds. A blocked message gets 422 and is not stored or sent to anyone.

### `POST /api/matches/:id/ask`

Questions can also be about real cricket: a player, a league, a team or two teams against each other. Then `source` is `real_player`, `real_most`, `real_ranking`, `real_team` or `real_champion`, and the numbers are counted from the matches of Cricsheet.

Takes `{ "question": "What is the run rate?" }`, up to 300 characters. The limit is 10 a minute. Returns **200**:

```json
{
  "answer": "Australia are scoring at 6.96 runs an over (Australia 29/2 in 4.1 overs).",
  "source": "run_rate",
  "grounded": true
}
```

`source` names the function that gave the answer:

- **The score:** `current_score`, `score_in_overs`, `what_is_left`, `run_rate`, `required_rate`, `innings_comparison`, `partnership`
- **Players:** `top_scorer`, `top_wicket_taker`, `best_rates`, `batter_stats`, `bowler_stats`, `milestones`
- **The match itself:** `teams`, `about_match`, for questions like "When was this match played?"
- **Balls and wickets:** `last_balls`, `one_ball`, `over_summary`, `wicket`, `dismissals`, `boundary`, `boundaries`, `extras`
- **Anything that can be counted:** `count`, for questions like "Which over had the most runs?", "Where has Owen scored?" or "How many dot balls in the powerplay?"

A question that the match data cannot answer also gets 200, with `"grounded": false` and `"source": "refusal"`. So does one that only the AI could route while it is not available. The text of the answer says which of the two it was.

## Admin endpoint

### `POST /api/matches/:id/simulate`

Admin token required. Bowls immediately. The body is optional.

```json
{ "count": 2, "outcome": "6" }
```

`count` is 1 to 6, and 1 by default. `outcome` is one of `0`, `1`, `2`, `3`, `4`, `6`, `wide`, `noball`, `bye`, `legbye`, `wicket`, `bowled`, `caught`, `lbw`, `stumped`, `runout`, sent as a string. Without it, the script decides. For a real match, `outcome` gets 400, because its balls are known. Returns **200** with `{ "balls": [...] }`. On a free hit, a forced dismissal becomes a run out, because that is the only one the laws allow here.

## Push alerts (no token)

| Endpoint                       | Purpose                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `GET /api/push/config`         | `{ "publicKey": "…" }`, or `null` when alerts are not set up                                  |
| `POST /api/matches/:id/push`   | Takes the browser's subscription, `{ "endpoint", "keys": { "p256dh", "auth" } }`. Returns 201 |
| `DELETE /api/matches/:id/push` | Takes `{ "endpoint" }` and stops the alerts of this match                                     |

Alerts are kept for each match separately. Each one holds `{ "title", "body", "matchId", "path" }`, where `path` is the page of the match.

## WebSocket

Connect to `/ws?matchId=demo&since=<seq>`. No token is needed.

| `since`                    | What you get                                                                   |
| -------------------------- | ------------------------------------------------------------------------------ |
| not given                  | Live balls only                                                                |
| `0`                        | Every stored ball, then live. For a first load, `GET /balls?last=30` is faster |
| `N`                        | Every ball after `N`, then live                                                |
| later than the newest ball | Live balls only                                                                |

To reconnect, use the `seq` of the last ball you received. Each missed ball arrives once, in order, before any live one. A long history is sent in chunks of 200 balls. The next chunk follows only when the last one has left the server, so a slow client cannot fill its memory.

The first message is always `state`. Only `ball` messages have a `seq`. New message types may be added, so ignore the ones you do not know.

### `state`

The full scorecard up to and including `lastSeq`.

```json
{
  "type": "state",
  "matchId": "demo",
  "title": "Floodlit T20: Australia v India",
  "round": 1,
  "lastSeq": 26,
  "state": { "status": "live", "currentInnings": 1, "target": null, "result": null, "innings": [] }
}
```

`innings` holds the batters, bowlers, extras, overs and fall of wickets. The full type is `MatchState` in `packages/shared/src/types.ts`.

### `scores`

The scores of all matches, whichever one you watch. It comes after `state` and then every 5 seconds.

```json
{
  "type": "scores",
  "matches": [
    {
      "id": "demo",
      "score": [{ "innings": 1, "teamId": "aus", "runs": 29, "wickets": 2, "overs": "4.1" }],
      "target": null,
      "result": null
    }
  ]
}
```

### `ball`

The same object as in `GET /balls`.

### `commentary`

Arrives after its ball. A second one for the same ball replaces the first: a template line comes at once, and an AI line may follow.

```json
{
  "type": "commentary",
  "matchId": "demo",
  "ballSeq": 27,
  "text": "Harper cuts Axar to third man for 1.",
  "source": "template",
  "textHi": "आचारी ने थर्ड मैन की ओर खेलकर 1 रन लिया।",
  "sourceHi": "template"
}
```

### `crowd`

How many fans are watching over all servers, and the cards they held up since the last such message. It is sent at most once a second, and only when there is news.

```json
{ "type": "crowd", "matchId": "demo", "watching": 12, "waves": { "4": 3, "👏": 1 } }
```

A client can hold up a card by sending `{ "type": "wave", "placard": "6" }`. The cards are `4`, `6`, `OUT`, `👏` and `🥁`. One client can wave about six times a second.

### `reactions`

How many fans on all servers sent each reaction since the last such message. It comes at most once a second, and only when somebody reacted.

```json
{ "type": "reactions", "matchId": "demo", "counts": { "fire": 12, "clap": 3 } }
```

It has no `seq`, and it is never stored or replayed. A client that is still catching up, or that has unread messages waiting on a slow connection, does not get it.

A client reacts by sending `{ "type": "reaction", "reaction": "fire" }`, without an account. The reactions are `fire`, `shocked`, `clap` and `heartbreak`. The server counts at most five from one connection in any second. It ignores the rest, and everything else that a client sends.

### `chat`

```json
{
  "type": "chat",
  "id": 5,
  "matchId": "demo",
  "userId": "074dae9c-…",
  "name": "Asha",
  "text": "What a shot!",
  "createdAt": "2026-12-22T18:41:40.613Z"
}
```

`name` and `text` are written by users. Show them as text, never as HTML.

### `chat_removed`

`{ "type": "chat_removed", "matchId": "demo", "id": 5 }`. AI moderation answered late and rejected a message that was already out. Remove it from the screen.

### `prediction_result`

Sent once when an over is settled. Each client works out its own points.

```json
{
  "type": "prediction_result",
  "matchId": "demo",
  "round": 1,
  "innings": 1,
  "over": 4,
  "runs": 9,
  "bucket": "6-10"
}
```

### `leaderboard`

Sent after each settlement: `{ "type": "leaderboard", "matchId": "demo", "leaderboard": [...] }`.

### `innings_summary`

```json
{
  "type": "innings_summary",
  "matchId": "demo",
  "round": 1,
  "innings": 1,
  "summary": "…",
  "highlights": ["…", "…", "…"],
  "source": "template"
}
```

### `error`

Sent just before the server closes a socket that it cannot serve.

| `code`            | Close code | Meaning                                                          |
| ----------------- | ---------- | ---------------------------------------------------------------- |
| `invalid_since`   | 4400       | `since` is not a whole number                                    |
| `match_not_found` | 4404       | No such match                                                    |
| `unavailable`     | 1013       | The match could not be loaded, or this server is full. Try again |

The server closes with 1012 when it restarts. It pings every 25 seconds and drops sockets that do not answer, or that fall more than 1 MB behind. In each case, reconnect with `since`.
