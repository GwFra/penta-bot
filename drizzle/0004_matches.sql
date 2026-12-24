CREATE TABLE "matches" (
	"match_id" text PRIMARY KEY NOT NULL,
	"queue_id" integer,
	"game_start" timestamp with time zone,
	"game_duration_s" integer,
	"patch" text,
	"processed_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "champion_id" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "champion_name" text;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "win" boolean;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "kills" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "deaths" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "assists" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "double_kills" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "triple_kills" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "quadra_kills" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "largest_multi_kill" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "largest_killing_spree" integer;--> statement-breakpoint
ALTER TABLE "match_stats" ADD COLUMN "poro_explosions" integer;