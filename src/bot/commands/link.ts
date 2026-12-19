import {
  linkRiotAccount,
  parseGameName,
} from "../../features/accounts/accountLink.ts";
import { RIOT_TAG_LINE } from "../../riot/client.ts";
import type { Command } from "../types.ts";

const USAGE = `Usage: \`!link <your game name>\` - the part of your Riot ID before the #. The bot only supports ${RIOT_TAG_LINE} accounts.`;

// !link <game name>: links the member's League account by its Riot ID game
// name on EUW. Replaces reading it from Discord connections, which Discord
// no longer exposes.
const link: Command = {
  name: "link",
  async execute(message, args, { riot, users, logger }) {
    // The game name is echoed back, so never let it ping anyone
    // (e.g. `!link @everyone`).
    const reply = (content: string) =>
      message.reply({ content, allowedMentions: { parse: [] } });

    const input = args.join(" ");
    if (!input) return void reply(USAGE);

    const gameName = parseGameName(input);
    if (!gameName) {
      return void reply(
        `Only ${RIOT_TAG_LINE} accounts are supported. ${USAGE}`,
      );
    }

    const discordUser = {
      id: message.author.id,
      username: message.author.username,
    };
    try {
      const result = await linkRiotAccount(discordUser, gameName, {
        riot,
        users,
      });
      switch (result.status) {
        case "linked":
          logger.info("Linked {username} to League account {lolName}", {
            discordId: discordUser.id,
            username: discordUser.username,
            lolName: result.riotId,
            puuid: result.user.puuid,
          });
          return void (await reply(
            `Linked your League account **${result.riotId}**. Your ARAM games will be tracked from now on.`,
          ));
        case "not_found":
          return void (await reply(
            `Couldn't find **${result.riotId}**. Check the spelling of your game name (the part before the #).`,
          ));
        case "taken":
          return void (await reply(
            `**${result.riotId}** is already linked to another member.`,
          ));
      }
    } catch (err) {
      logger.error("!link failed for {username}", {
        discordId: discordUser.id,
        username: discordUser.username,
        err,
      });
      await reply("Couldn't link your account. Please try again later.");
    }
  },
};

export default link;
