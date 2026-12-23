import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  Bucket,
  CommentarySource,
  Direction,
  ExtraType,
  MatchState,
  Stroke,
  WicketKind,
  Zone,
} from "@krikbuzz/shared";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"fan" | "admin">().notNull().default("fan"),
  createdAt: createdAt(),
});

/** One row per match. `state` is the snapshot after `lastSeq`; locking this row serialises all writers. */
export const matches = pgTable("matches", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  round: integer("round").notNull().default(1),
  lastSeq: integer("last_seq").notNull().default(0),
  state: jsonb("state").$type<MatchState>().notNull(),
  lastBallAt: bigint("last_ball_at", { mode: "number" }).notNull().default(0),
  createdAt: createdAt(),
});

/** Append-only ball log. The scorecard is a fold over these rows. */
export const balls = pgTable(
  "balls",
  {
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id),
    seq: integer("seq").notNull(),
    round: integer("round").notNull(),
    innings: integer("innings").$type<1 | 2>().notNull(),
    over: integer("over").notNull(),
    ballInOver: integer("ball_in_over").notNull(),
    battingTeamId: text("batting_team_id").notNull(),
    strikerId: text("striker_id").notNull(),
    nonStrikerId: text("non_striker_id").notNull(),
    bowlerId: text("bowler_id").notNull(),
    batRuns: integer("bat_runs").notNull(),
    boundary: integer("boundary").$type<4 | 6>(),
    extraType: text("extra_type").$type<ExtraType>(),
    extraRuns: integer("extra_runs").notNull(),
    freeHit: boolean("free_hit").notNull(),
    wicketKind: text("wicket_kind").$type<WicketKind>(),
    playerOutId: text("player_out_id"),
    fielderId: text("fielder_id"),
    scoreRuns: integer("score_runs").notNull(),
    scoreWickets: integer("score_wickets").notNull(),
    scoreLegalBalls: integer("score_legal_balls").notNull(),
    /** Epoch milliseconds, written just before commit. Clients use it to measure latency. */
    ts: bigint("ts", { mode: "number" }).notNull(),
    /** What the batter did. Null for a wide, and for balls bowled before this was recorded. */
    stroke: text("stroke").$type<Stroke>(),
    zone: text("zone").$type<Zone>(),
    /** Only for a six. Null for balls bowled before this was recorded. */
    direction: text("direction").$type<Direction>(),
    commentary: text("commentary"),
    commentarySource: text("commentary_source").$type<CommentarySource>(),
    commentaryHi: text("commentary_hi"),
    commentaryHiSource: text("commentary_hi_source").$type<CommentarySource>(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seq] }),
    index("balls_over_idx").on(t.matchId, t.round, t.innings, t.over),
  ],
);

export const predictions = pgTable(
  "predictions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id),
    round: integer("round").notNull(),
    innings: integer("innings").$type<1 | 2>().notNull(),
    over: integer("over").notNull(),
    bucket: text("bucket").$type<Bucket>().notNull(),
    status: text("status").$type<"pending" | "settled" | "void">().notNull().default("pending"),
    points: integer("points"),
    actualRuns: integer("actual_runs"),
    createdAt: createdAt(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    unique("predictions_once_per_over").on(t.userId, t.matchId, t.round, t.innings, t.over),
    index("predictions_over_idx").on(t.matchId, t.round, t.innings, t.over),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("chat_match_idx").on(t.matchId, t.id)],
);

export const inningsSummaries = pgTable(
  "innings_summaries",
  {
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id),
    round: integer("round").notNull(),
    innings: integer("innings").$type<1 | 2>().notNull(),
    summary: text("summary").notNull(),
    highlights: jsonb("highlights").$type<string[]>().notNull(),
    source: text("source").$type<CommentarySource>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.round, t.innings] })],
);

/** Validated AI text, keyed by a hash of the facts it was written from. Templates are never stored here. */
export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  createdAt: createdAt(),
});

/** AI text that failed the check against its facts. It was never shown to fans. */
export const aiRejections = pgTable("ai_rejections", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  purpose: text("purpose").$type<"commentary" | "summary">().notNull(),
  text: text("text").notNull(),
  problem: text("problem").notNull(),
  about: text("about").notNull(),
  createdAt: createdAt(),
});

/** Requests to each AI provider per quota day, so the limits are shared by all instances and survive restarts. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    day: date("day").notNull(),
    provider: text("provider").notNull().default("gemini"),
    requests: integer("requests").notNull(),
    /** The part of `requests` used by commentary and summaries. */
    background: integer("background").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.provider] })],
);

/** One row for each match that a browser wants to hear about. The browser has the same endpoint in all. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").notNull(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.endpoint] })],
);
