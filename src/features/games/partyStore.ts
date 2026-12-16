import type { Redis } from "ioredis";

// A Discord party's lobby, kept as a Redis hash keyed by party id:
//   { [discordId]: puuid, ..., updatedAt: ISO timestamp }
export type PartyHash = Record<string, string>;

// How long a match stays claimed. Only needs to outlast the burst of
// game-end events from one game; a day leaves plenty of margin.
const MATCH_CLAIM_TTL_SECONDS = 24 * 60 * 60;

export function createPartyStore(
  redis: Pick<Redis, "hset" | "hgetall" | "set">,
) {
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

    // Every party member leaving the game (in every server they share with
    // the bot) fires a game-end event. Returns true for exactly one of them,
    // so a match is only saved and posted once.
    async claimMatch(matchId: string): Promise<boolean> {
      const result = await redis.set(
        `match:${matchId}`,
        "1",
        "EX",
        MATCH_CLAIM_TTL_SECONDS,
        "NX",
      );
      return result === "OK";
    },
  };
}

export type PartyStore = ReturnType<typeof createPartyStore>;
