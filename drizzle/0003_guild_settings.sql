CREATE TABLE "guild_settings" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"results_channel_id" text,
	"timezone" text DEFAULT 'Europe/London',
	"dashboard_share_token" text,
	"created_at" timestamp with time zone DEFAULT now()
);
