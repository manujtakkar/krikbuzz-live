CREATE TABLE "ai_rejections" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"text" text NOT NULL,
	"problem" text NOT NULL,
	"about" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "stroke" text;--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "zone" text;--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "commentary_hi" text;--> statement-breakpoint
ALTER TABLE "balls" ADD COLUMN "commentary_hi_source" text;