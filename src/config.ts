// The one place environment variables are read. index.ts calls loadConfig()
// at startup so a missing variable fails fast, before anything connects.
import "dotenv/config";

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
  databaseUrl: string;
  // Optional - ioredis falls back to localhost:6379 when unset.
  redisUrl?: string;
  port: string | number;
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
    databaseUrl: requireEnv("DATABASE_URL"),
    redisUrl: process.env.REDIS_URL,
    port: process.env.PORT || 3000,
  };
}
