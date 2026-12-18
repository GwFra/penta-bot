import type { Message } from "discord.js";
import type { RiotClient } from "../riot/client.ts";
import type { UserRepo } from "../features/accounts/userRepo.ts";
import type { StatsRepo } from "../features/pentas/statsRepo.ts";
import type { GuildSettingsRepo } from "../features/guilds/guildSettingsRepo.ts";
import type { PartyStore } from "../features/games/partyStore.ts";
import type { Announce } from "../features/games/matchResults.ts";
import type { GameWatchers } from "../features/games/watcher.ts";
import type { Logger } from "../lib/logger.ts";

// Everything commands and event handlers need, created once in index.ts.
export interface BotContext {
  riot: RiotClient;
  users: UserRepo;
  stats: StatsRepo;
  // Per-server settings, e.g. the results channel.
  guildSettings: GuildSettingsRepo;
  parties: PartyStore;
  // Posts in a server's results channel.
  announce: Announce;
  // One spectator-API watcher per Discord party in an ARAM session.
  watchers: GameWatchers;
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
