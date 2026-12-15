import type { Client } from "discord.js";
import {
  handleGameEnd,
  handleGameStart,
  isInAram,
} from "../../features/games/tracking.ts";
import type { BotContext } from "../types.ts";

export function registerPresenceUpdate(client: Client, ctx: BotContext): void {
  client.on("presenceUpdate", async (oldPresence, newPresence) => {
    if (!newPresence?.user) return;

    // These flags work for getting us from a lobby & into a game to leaving the game
    const wasInAram = isInAram(oldPresence);
    const nowInAram = isInAram(newPresence);

    // Fires for every status change of every member, so debug level only.
    ctx.logger.debug("Presence update for {username}", {
      discordId: newPresence.userId,
      username: newPresence.user.username,
      wasInAram,
      nowInAram,
      activities: newPresence.activities,
    });

    /**
     * Redefine the presence to be:
     * 1. Once an initial lobby change has been detected - add all players discord ids into a redis hash under a party id party.id from within the presence.activity
     * 2. Once the next detection comes through for a player that has that state previously, start polling the endpoint to fetch the matchId
     * 3. With that matchId determine who else in that redis hash is in that game and add all them into the active_players queue
     * 4. Once the game has ended (with the existing flag), obtain the match stats for one player and go from there, highlighting who else was there
     * 5. Then normal flow to detect pentakills and otherwise
     */

    if (!wasInAram && nowInAram) {
      await handleGameStart(newPresence, ctx);
    } else if (wasInAram && !nowInAram) {
      await handleGameEnd(oldPresence!, newPresence, ctx);
    }
  });
}
