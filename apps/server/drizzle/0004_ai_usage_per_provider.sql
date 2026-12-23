-- Each AI provider has a daily limit of its own. Everything counted so far was for Gemini.
ALTER TABLE "ai_usage" ADD COLUMN "provider" text DEFAULT 'gemini' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage" DROP CONSTRAINT "ai_usage_pkey";--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_day_provider_pk" PRIMARY KEY("day","provider");
