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
import { createShutdown } from "./lib/shutdown.ts";
import { createRiotClient } from "./riot/client.ts";
import { createUserRepo } from "./features/accounts/userRepo.ts";
import { linkLeagueAccount } from "./features/accounts/accountLink.ts";
import { createStatsRepo } from "./features/pentas/statsRepo.ts";
import { createGuildSettingsRepo } from "./features/guilds/guildSettingsRepo.ts";
import { createPartyStore } from "./features/games/partyStore.ts";
import { createGameWatchers } from "./features/games/watcher.ts";
import { startWebServer, type HealthStatus } from "./web/server.ts";

// How long /healthz waits for Redis to answer a PING.
const REDIS_PING_TIMEOUT_MS = 2000;

const config = loadConfig();
const logger = createLogger(config.logging);

const db = createDb(config.databaseUrl);
const client = createClient();
const redis = createRedis(config.redisUrl);
const guildSettings = createGuildSettingsRepo(db);
const deps = {
  riot: createRiotClient({ ...config.riot, logger }),
  users: createUserRepo(db),
  stats: createStatsRepo(db),
  guildSettings,
  parties: createPartyStore(redis),
  announce: createAnnouncer(client, guildSettings, logger),
  logger,
};
const ctx: BotContext = { ...deps, watchers: createGameWatchers(deps) };

registerEvents(client, commands, ctx);

// ioredis queues commands while disconnected, so the ping gets a timeout.
const pingRedis = (): Promise<boolean> =>
  Promise.race([
    redis.ping().then(() => true),
    new Promise<boolean>((resolve) =>
      setTimeout(resolve, REDIS_PING_TIMEOUT_MS, false).unref(),
    ),
  ]).catch(() => false);

const health = async (): Promise<HealthStatus> => ({
  discord: client.isReady() ? "ready" : "not ready",
  redis: (await pingRedis()) ? "ok" : "down",
});

const server = startWebServer({
  port: config.port,
  oauth: config.oauth,
  sessionSecret: config.sessionSecret,
  health,
  logger,
  linkAccount: (user, connections) => linkLeagueAccount(user, connections, ctx),
});
client.login(config.discordToken);

// Hosts send SIGTERM on every deploy; Ctrl+C sends SIGINT. Watchers keep
// their state in Redis and resume on the next start.
const shutdown = createShutdown({
  logger,
  steps: [
    {
      name: "close the web server",
      run: () =>
        new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve())),
        ),
    },
    { name: "stop game watchers", run: () => ctx.watchers.stop() },
    { name: "disconnect from Discord", run: () => client.destroy() },
    { name: "close Redis", run: () => redis.quit() },
  ],
});
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => void shutdown(signal));
}
