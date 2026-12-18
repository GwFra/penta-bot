// The one place environment variables are read. index.ts calls loadConfig()
// at startup so a missing variable fails fast, before anything connects.
import "dotenv/config";
import type { LoggingConfig } from "./lib/logger.ts";

const DEFAULT_LOG_FILE = "logs/penta-bot.log";

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export interface Config {
  discordToken: string;
  oauth: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  };
  riot: {
    apiKey: string;
    // Regional routing host for account/match APIs, e.g. https://europe.api.riotgames.com
    regionalBaseUrl: string;
  };
  // Signs cookies set by the web server (the OAuth state).
  sessionSecret: string;
  databaseUrl: string;
  // Optional - ioredis falls back to localhost:6379 when unset.
  redisUrl?: string;
  port: string | number;
  logging: LoggingConfig;
}

export function loadConfig(): Config {
  return {
    discordToken: requireEnv("DISCORD_TOKEN"),
    oauth: {
      clientId: requireEnv("CLIENT_ID"),
      clientSecret: requireEnv("CLIENT_SECRET"),
      redirectUri: requireEnv("REDIRECT_URI"),
    },
    riot: {
      apiKey: requireEnv("RIOT_API_KEY"),
      regionalBaseUrl: requireEnv("RIOT_BASE_API"),
    },
    sessionSecret: requireEnv("SESSION_SECRET"),
    databaseUrl: requireEnv("DATABASE_URL"),
    redisUrl: process.env.REDIS_URL,
    port: process.env.PORT || 3000,
    logging: {
      level: process.env.LOG_LEVEL || "info",
      // Set LOG_FILE to an empty value to turn the file off.
      file: (process.env.LOG_FILE ?? DEFAULT_LOG_FILE) || undefined,
      // Optional - only sent to Seq when SEQ_URL is set.
      seq: process.env.SEQ_URL
        ? {
            serverUrl: process.env.SEQ_URL,
            apiKey: process.env.SEQ_API_KEY || undefined,
          }
        : undefined,
    },
  };
}
