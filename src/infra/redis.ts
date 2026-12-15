import { Redis } from "ioredis";

// Falls back to localhost:6379 when no URL is configured.
export const createRedis = (redisUrl?: string): Redis =>
  redisUrl ? new Redis(redisUrl) : new Redis();
