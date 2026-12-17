import { ARAM_QUEUE } from "../../riot/client.ts";
import type { Command } from "../types.ts";

const MATCH_COUNT = 10;

const history: Command = {
  name: "history",
  async execute(message, _args, { riot, users, logger }) {
    // Account linking (features/accounts/accountLink.ts) already resolved and stored
    // the puuid for this Discord ID, so we can pull it straight from the DB
    // instead of hitting Riot's account API again here.
    const mentionedUser = message.mentions.users.first();
    const trackedUser = await users.getUserByDiscordId(
      mentionedUser?.id ?? message.author.id,
    );

    if (!trackedUser?.puuid) {
      return void message.reply(
        mentionedUser
          ? `${mentionedUser.username} hasn't linked their League account yet.`
          : "You haven't linked your League account yet - link it via Discord connections first.",
      );
    }

    // Could make this loading thing a bit more interesting
    const reply = await message.reply(`Fetching match history...`);

    try {
      const puuid = trackedUser.puuid;
      // Normal ARAM only: Mayhem matches never come back from match-v5.
      const matchIds = await riot.getMatchIds(puuid, MATCH_COUNT, undefined, [
        ARAM_QUEUE,
      ]);

      // One match at a time, so a run never has more than one Riot request
      // in flight - several people using this at once would otherwise burst
      // the rate limit.
      const totals = { kills: 0, deaths: 0, assists: 0 };
      for (const matchId of matchIds) {
        const match = await riot.getMatch(matchId);
        const participant = match.info.participants.find(
          (p) => p.puuid === puuid,
        );
        if (!participant) {
          logger.warn("{puuid} is not a participant in {matchId}", {
            puuid,
            matchId,
          });
          continue;
        }
        totals.kills += participant.kills;
        totals.deaths += participant.deaths;
        totals.assists += participant.assists;
      }

      await reply.edit(
        `Match Results (ARAM): ${totals.kills}/${totals.deaths}/${totals.assists}`,
      );
    } catch (err) {
      logger.error("Failed to fetch match history for {discordId}", {
        discordId: trackedUser.discordId,
        err,
      });
      await reply.edit("Error fetching match history. Please try again later.");
    }
  },
};

export default history;
