import { eq } from "drizzle-orm";
import type { Db } from "../../infra/db/index.ts";
import { guildSettings, type GuildSettings } from "../../infra/db/schema.ts";

export function createGuildSettingsRepo(db: Db) {
  return {
    // The server's settings, or null if none have been saved.
    async get(guildId: string): Promise<GuildSettings | null> {
      const [settings] = await db
        .select()
        .from(guildSettings)
        .where(eq(guildSettings.guildId, guildId));
      return settings ?? null;
    },

    // Creates the server's row if it has none yet.
    async setResultsChannel(guildId: string, channelId: string): Promise<void> {
      await db
        .insert(guildSettings)
        .values({ guildId, resultsChannelId: channelId })
        .onConflictDoUpdate({
          target: guildSettings.guildId,
          set: { resultsChannelId: channelId },
        });
    },
  };
}

export type GuildSettingsRepo = ReturnType<typeof createGuildSettingsRepo>;
