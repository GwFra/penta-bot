import type { Client } from "discord.js";
import type { BotContext } from "../types.ts";

export function registerReady(
  client: Client,
  { watchers, logger }: BotContext,
): void {
  client.once("clientReady", async () => {
    logger.info("Logged in as {tag}", { tag: client.user?.tag });
    // Picks up parties that were mid-session when the bot last stopped.
    // Waits for ready so results can be posted.
    try {
      const partyIds = await watchers.resume();
      if (partyIds.length > 0) {
        logger.info("Resumed watching {count} parties", {
          count: partyIds.length,
          partyIds,
        });
      }
    } catch (err) {
      logger.error("Failed to resume game watchers", { err });
    }
  });
}
