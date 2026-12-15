import type { Client } from "discord.js";
import type { BotContext, Command } from "../types.ts";

// TODO: Pick something cooler
export const PREFIX = "!";

// Dispatches `!name args...` messages to the matching command.
export function registerMessageCreate(
  client: Client,
  commands: Command[],
  ctx: BotContext,
): void {
  const byName = new Map(commands.map((c) => [c.name, c]));

  client.on("messageCreate", (message) => {
    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const [commandName, ...args] = message.content
      .slice(PREFIX.length)
      .trim()
      .split(/\s+/);
    const command = byName.get(commandName.toLowerCase());

    if (command) {
      ctx.logger.info("Running !{command} for {username}", {
        command: command.name,
        args,
        discordId: message.author.id,
        username: message.author.username,
      });
      command.execute(message, args, ctx);
    }
  });
}
