import type { Client } from "discord.js";
import {
  handleEnterAram,
  handleLeaveAram,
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
    // The League activity's fields are pulled out so Seq can filter on them
    // - e.g. to see what details/state show between back-to-back games.
    const league = newPresence.activities.find(
      (a) => a.name === "League of Legends",
    );
    ctx.logger.debug("Presence update for {username}", {
      discordId: newPresence.userId,
      username: newPresence.user.username,
      wasInAram,
      nowInAram,
      leagueDetails: league?.details,
      leagueState: league?.state,
      leaguePartyId: league?.party?.id,
      activities: newPresence.activities,
    });

    // Every ARAM update, not just the first: it keeps the player in their
    // party and restarts the party's watcher if it stopped while idle.
    // Games themselves are found by the watcher (features/games/watcher.ts).
    if (nowInAram) {
      await handleEnterAram(newPresence, ctx);
    } else if (wasInAram) {
      await handleLeaveAram(oldPresence!, ctx);
    }
  });
}
