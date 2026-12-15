import type { Message } from "discord.js";
import type { RiotClient } from "../riot/client.ts";
import type { UserRepo } from "../features/accounts/userRepo.ts";
import type { StatsRepo } from "../features/pentas/statsRepo.ts";
import type { PartyStore } from "../features/games/partyStore.ts";
import type { Logger } from "../lib/logger.ts";

// Everything commands and event handlers need, created once in index.ts.
export interface BotContext {
  riot: RiotClient;
  users: UserRepo;
  stats: StatsRepo;
  parties: PartyStore;
  logger: Logger;
}

export interface Command {
  name: string;
  execute(
    message: Message,
    args: string[],
    ctx: BotContext,
  ): void | Promise<void>;
}
