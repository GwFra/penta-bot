CREATE TABLE "match_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"match_id" text NOT NULL,
	"penta_kills" integer DEFAULT 0 NOT NULL,
	"snowballs_hit" integer DEFAULT 0 NOT NULL,
	"snowballs_missed" integer DEFAULT 0 NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "match_stats_user_id_match_id_unique" UNIQUE("user_id","match_id")
);
--> statement-breakpoint
CREATE TABLE "stolen_pentas" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"stolen_by" integer NOT NULL,
	"stolen_from" integer NOT NULL,
	"game_timestamp" integer NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"discord_id" text NOT NULL,
	"discord_name" text NOT NULL,
	"lol_name" text,
	"puuid" text,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "users_discord_id_unique" UNIQUE("discord_id"),
	CONSTRAINT "users_puuid_unique" UNIQUE("puuid")
);
--> statement-breakpoint
ALTER TABLE "match_stats" ADD CONSTRAINT "match_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stolen_pentas" ADD CONSTRAINT "stolen_pentas_stolen_by_users_id_fk" FOREIGN KEY ("stolen_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stolen_pentas" ADD CONSTRAINT "stolen_pentas_stolen_from_users_id_fk" FOREIGN KEY ("stolen_from") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;