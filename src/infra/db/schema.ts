import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  discordId: text("discord_id").notNull().unique(),
  discordName: text("discord_name").notNull(),
  lolName: text("lol_name"),
  puuid: text("puuid").unique(),
  createdAt: timestamp("created_at", {
    withTimezone: true,
  }).defaultNow(),
});

// One row per analysed match. Rows backfilled for matches saved before this
// table existed (migration 0005) only have match_id: the rest, and
// processed_at, stay null until the match is fetched again.
export const matches = pgTable("matches", {
  matchId: text("match_id").primaryKey(),
  queueId: integer("queue_id"),
  gameStart: timestamp("game_start", { withTimezone: true }),
  gameDurationS: integer("game_duration_s"),
  // e.g. "15.24", from info.gameVersion.
  patch: text("patch"),
  processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow(),
});

// One row per tracked player per match. Everything added after
// pentas/snowballs is nullable: rows saved before then don't have it.
export const matchStats = pgTable(
  "match_stats",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.matchId, { onDelete: "cascade" }),
    championId: integer("champion_id"),
    championName: text("champion_name"),
    teamId: integer("team_id"),
    win: boolean("win"),
    kills: integer("kills"),
    deaths: integer("deaths"),
    assists: integer("assists"),
    doubleKills: integer("double_kills"),
    tripleKills: integer("triple_kills"),
    quadraKills: integer("quadra_kills"),
    pentaKills: integer("penta_kills").notNull().default(0),
    largestMultiKill: integer("largest_multi_kill"),
    largestKillingSpree: integer("largest_killing_spree"),
    poroExplosions: integer("poro_explosions"),
    snowballsHit: integer("snowballs_hit").notNull().default(0),
    snowballsMissed: integer("snowballs_missed").notNull().default(0),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow(),
  },
  // The unique index also serves lookups by user_id alone (its leading
  // column), so user_id has no index of its own.
  (t) => [unique().on(t.userId, t.matchId)],
);

export const stolenPentas = pgTable(
  "stolen_pentas",
  {
    id: serial("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.matchId, { onDelete: "cascade" }),
    stolenBy: integer("stolen_by")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    stolenFrom: integer("stolen_from")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    gameTimestamp: integer("game_timestamp").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow(),
  },
  // One row per steal, so reprocessing a match can't count it twice.
  (t) => [unique().on(t.matchId, t.stolenBy, t.stolenFrom, t.gameTimestamp)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Match = typeof matches.$inferSelect;
export type MatchStats = typeof matchStats.$inferSelect;
export type StolenPenta = typeof stolenPentas.$inferSelect;

// Per-server settings, one row per Discord server. A server without a row
// uses the defaults (results in its system channel).
export const guildSettings = pgTable("guild_settings", {
  guildId: text("guild_id").primaryKey(),
  // Where match results are posted; set with !setup.
  resultsChannelId: text("results_channel_id"),
  timezone: text("timezone").default("Europe/London"),
  dashboardShareToken: text("dashboard_share_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type GuildSettings = typeof guildSettings.$inferSelect;
