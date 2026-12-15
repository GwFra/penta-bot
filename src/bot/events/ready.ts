import type { Client } from "discord.js";
import type { Logger } from "../../lib/logger.ts";

export function registerReady(client: Client, logger: Logger): void {
  client.once("clientReady", () => {
    logger.info("Logged in as {tag}", { tag: client.user?.tag });
  });
}
