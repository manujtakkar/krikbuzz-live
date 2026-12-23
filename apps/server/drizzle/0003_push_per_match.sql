-- A browser may now ask for the wickets of several matches, so its endpoint is no longer unique.
ALTER TABLE "push_subscriptions" DROP CONSTRAINT "push_subscriptions_pkey";--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_match_id_endpoint_pk" PRIMARY KEY("match_id","endpoint");
