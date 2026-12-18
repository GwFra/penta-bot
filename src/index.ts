// Startup: read config, create the shared clients, wire everything together.
// No feature logic lives here.
import { loadConfig } from "./config.ts";
import { createAnnouncer } from "./bot/announce.ts";
import { createClient } from "./bot/client.ts";
import { commands } from "./bot/commands/index.ts";
import { registerEvents } from "./bot/events/index.ts";
import type { BotContext } from "./bot/types.ts";
import { createDb } from "./infra/db/index.ts";
import { createRedis } from "./infra/redis.ts";
import { createLogger } from "./lib/logger.ts";
import { createRiotClient } from "./riot/client.ts";
import { createUserRepo } from "./features/accounts/userRepo.ts";
import { linkLeagueAccount } from "./features/accounts/accountLink.ts";
import { createStatsRepo } from "./features/pentas/statsRepo.ts";
import { createGuildSettingsRepo } from "./features/guilds/guildSettingsRepo.ts";
import { createPartyStore } from "./features/games/partyStore.ts";
import { createGameWatchers } from "./features/games/watcher.ts";
import { startWebServer } from "./web/server.ts";

const config = loadConfig();
const logger = createLogger(config.logging);

const db = createDb(config.databaseUrl);
const client = createClient();
const guildSettings = createGuildSettingsRepo(db);
const deps = {
  riot: createRiotClient({ ...config.riot, logger }),
  users: createUserRepo(db),
  stats: createStatsRepo(db),
  guildSettings,
  parties: createPartyStore(createRedis(config.redisUrl)),
  announce: createAnnouncer(client, guildSettings, logger),
  logger,
};
const ctx: BotContext = { ...deps, watchers: createGameWatchers(deps) };

registerEvents(client, commands, ctx);

startWebServer({
  port: config.port,
  oauth: config.oauth,
  sessionSecret: config.sessionSecret,
  logger,
  linkAccount: (user, connections) => linkLeagueAccount(user, connections, ctx),
});
client.login(config.discordToken);
