import type { Redis } from "ioredis";

// A Discord party's lobby, kept as a Redis hash keyed by party id:
//   { [discordId]: puuid, ..., updatedAt: ISO timestamp }
export type PartyHash = Record<string, string>;

export function createPartyStore(redis: Pick<Redis, "hset" | "hgetall">) {
  return {
    // Adds (or refreshes) a player in the party and bumps updatedAt.
    async addPlayer(
      partyId: string,
      discordId: string,
      puuid: string,
    ): Promise<void> {
      await redis.hset(partyId, {
        [discordId]: puuid,
        updatedAt: new Date().toISOString(),
      });
    },

    getParty: (partyId: string): Promise<PartyHash> => redis.hgetall(partyId),
  };
}

export type PartyStore = ReturnType<typeof createPartyStore>;
