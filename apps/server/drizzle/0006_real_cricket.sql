CREATE TABLE "cricket_answers" (
	"key" text PRIMARY KEY NOT NULL,
	"body" jsonb NOT NULL,
	"fetched_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_lines" (
	"game_id" text NOT NULL,
	"innings" integer NOT NULL,
	"player_id" text NOT NULL,
	"team" text NOT NULL,
	"batted" integer,
	"runs" integer DEFAULT 0 NOT NULL,
	"balls" integer DEFAULT 0 NOT NULL,
	"fours" integer DEFAULT 0 NOT NULL,
	"sixes" integer DEFAULT 0 NOT NULL,
	"is_out" boolean DEFAULT false NOT NULL,
	"how" text,
	"bowled" integer,
	"bowl_balls" integer DEFAULT 0 NOT NULL,
	"bowl_runs" integer DEFAULT 0 NOT NULL,
	"wickets" integer DEFAULT 0 NOT NULL,
	"maidens" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "game_lines_game_id_innings_player_id_pk" PRIMARY KEY("game_id","innings","player_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" text PRIMARY KEY NOT NULL,
	"competition" text NOT NULL,
	"season" text NOT NULL,
	"date" date NOT NULL,
	"event" text NOT NULL,
	"venue" text NOT NULL,
	"team_a" text NOT NULL,
	"team_b" text NOT NULL,
	"winner" text,
	"is_tie" boolean NOT NULL,
	"result" text NOT NULL,
	"innings" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"team" text NOT NULL,
	"last_played" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stat_files" (
	"name" text PRIMARY KEY NOT NULL,
	"read_at" bigint NOT NULL,
	"games" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_lines" ADD CONSTRAINT "game_lines_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_lines_player_idx" ON "game_lines" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "games_competition_idx" ON "games" USING btree ("competition","date");--> statement-breakpoint
CREATE INDEX "games_team_a_idx" ON "games" USING btree ("team_a","date");--> statement-breakpoint
CREATE INDEX "games_team_b_idx" ON "games" USING btree ("team_b","date");