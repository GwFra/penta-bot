import type { Client } from "discord.js";
import type { Announce } from "../features/games/matchResults.ts";
import type { Logger } from "../lib/logger.ts";

// Posts in a server's system channel. Mentions are rendered but don't ping
// anyone - this goes out after every tracked game. Skipped (and logged) if
// the server is unknown or has no system channel; send failures are logged.
export const createAnnouncer =
  (client: Client, logger: Logger): Announce =>
  async (guildId, content, logContext = {}) => {
    const guild = guildId ? client.guilds.cache.get(guildId) : undefined;
    const channel = guild?.systemChannel;
    if (!guild || !channel) {
      logger.warn("Server {guildId} has no system channel to post results in", {
        ...logContext,
        guildId,
      });
      return;
    }
    try {
      await channel.send({ content, allowedMentions: { parse: [] } });
      logger.info("Posted results in #{channelName}", {
        ...logContext,
        guildId,
        channelName: channel.name,
      });
    } catch (err) {
      logger.error("Failed to post results in #{channelName}", {
        ...logContext,
        guildId,
        channelName: channel.name,
        err,
      });
    }
  };
