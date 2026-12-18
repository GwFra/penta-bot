import { PermissionFlagsBits } from "discord.js";
import { canPostIn } from "../announce.ts";
import type { Command } from "../types.ts";

// !setup #channel - where this server's match results are posted. Only for
// members who can manage the server.
const setup: Command = {
  name: "setup",
  async execute(message, _args, { guildSettings, logger }) {
    const { guild, member } = message;
    if (!guild || !member) {
      return void message.reply("`!setup` only works in a server.");
    }
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return void message.reply(
        "You need the Manage Server permission to use `!setup`.",
      );
    }

    const channel = message.mentions.channels.first();
    if (!channel || !("guild" in channel) || channel.guild.id !== guild.id) {
      return void message.reply(
        "Usage: `!setup #channel` - the channel to post match results in.",
      );
    }
    if (!canPostIn(guild, channel)) {
      return void message.reply(
        `I can't send messages in ${channel} - give me View Channel and Send Messages there first.`,
      );
    }

    try {
      await guildSettings.setResultsChannel(guild.id, channel.id);
      logger.info("Results channel for {guildId} set to #{channelName}", {
        guildId: guild.id,
        channelId: channel.id,
        channelName: channel.name,
        discordId: message.author.id,
      });
      await message.reply(`Match results will be posted in ${channel}.`);
    } catch (err) {
      logger.error("Failed to set the results channel for {guildId}", {
        guildId: guild.id,
        err,
      });
      await message.reply("Couldn't save that. Please try again later.");
    }
  },
};

export default setup;
