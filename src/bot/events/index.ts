import type { Client } from "discord.js";
import type { BotContext, Command } from "../types.ts";
import { registerMessageCreate } from "./messageCreate.ts";
import { registerPresenceUpdate } from "./presenceUpdate.ts";
import { registerReady } from "./ready.ts";

export function registerEvents(
  client: Client,
  commands: Command[],
  ctx: BotContext,
): void {
  registerReady(client, ctx.logger);
  registerMessageCreate(client, commands, ctx);
  registerPresenceUpdate(client, ctx);
}
