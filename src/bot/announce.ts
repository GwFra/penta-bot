import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type SendableChannels,
} from "discord.js";
import type { GuildSettingsRepo } from "../features/guilds/guildSettingsRepo.ts";
import type { Announce } from "../features/games/matchResults.ts";
import type { Logger } from "../lib/logger.ts";

// Whether the bot can post in `channel`: a text channel it can see and send
// messages in.
export function canPostIn(
  guild: Guild,
  channel: GuildBasedChannel | null | undefined,
): channel is GuildBasedChannel & SendableChannels {
  if (!channel?.isSendable()) return false;
  const me = guild.members.me;
  return Boolean(
    me &&
    channel
      .permissionsFor(me)
      ?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
      ]),
  );
}

// Posts in a server's results channel: the one set with !setup, else its
// system channel. A channel the bot can't post in is logged and skipped,
// and if neither works the results aren't posted. Mentions are rendered but
// don't ping anyone - this goes out after every tracked game. Send failures
// are logged.
export const createAnnouncer =
  (
    client: Client,
    guildSettings: Pick<GuildSettingsRepo, "get">,
    logger: Logger,
  ): Announce =>
  async (guildId, content, logContext = {}) => {
    const log = logger.child({ ...logContext, guildId });
    const guild = guildId ? client.guilds.cache.get(guildId) : undefined;
    if (!guild) {
      log.warn("Server {guildId} is unknown, not posting results");
      return;
    }

    let configuredId: string | null | undefined;
    try {
      configuredId = (await guildSettings.get(guild.id))?.resultsChannelId;
    } catch (err) {
      log.error("Failed to read settings for server {guildId}", { err });
    }
    if (configuredId) {
      const configured = guild.channels.cache.get(configuredId);
      if (canPostIn(guild, configured)) return post(configured);
      log.warn(
        "Can't post in results channel {channelId}, trying the system channel",
        { channelId: configuredId },
      );
    }

    const system = guild.systemChannel;
    if (canPostIn(guild, system)) return post(system);
    log.warn("Server {guildId} has no channel to post results in");

    async function post(channel: GuildBasedChannel & SendableChannels) {
      try {
        await channel.send({ content, allowedMentions: { parse: [] } });
        log.info("Posted results in #{channelName}", {
          channelName: channel.name,
        });
      } catch (err) {
        log.error("Failed to post results in #{channelName}", {
          channelName: channel.name,
          err,
        });
      }
    }
  };
