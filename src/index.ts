// Startup: read config, create the shared clients, wire everything together.
// No feature logic lives here.
import { loadConfig } from "./config.ts";
import { createClient } from "./bot/client.ts";
import { commands } from "./bot/commands/index.ts";
import { registerEvents } from "./bot/events/index.ts";
import type { BotContext } from "./bot/types.ts";
import { createDb } from "./infra/db/index.ts";
import { createRedis } from "./infra/redis.ts";
import { createRiotClient } from "./riot/client.ts";
import { createUserRepo } from "./features/accounts/userRepo.ts";
import { linkLeagueAccount } from "./features/accounts/accountLink.ts";
import { createStatsRepo } from "./features/pentas/statsRepo.ts";
import { createPartyStore } from "./features/games/partyStore.ts";
import { startWebServer } from "./web/server.ts";

const config = loadConfig();

const db = createDb(config.databaseUrl);
const ctx: BotContext = {
  riot: createRiotClient(config.riot),
  users: createUserRepo(db),
  stats: createStatsRepo(db),
  parties: createPartyStore(createRedis(config.redisUrl)),
};

const client = createClient();
registerEvents(client, commands, ctx);

startWebServer({
  port: config.port,
  oauth: config.oauth,
  linkAccount: (user, connections) => linkLeagueAccount(user, connections, ctx),
});
client.login(config.discordToken);
