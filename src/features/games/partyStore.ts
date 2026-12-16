import type { Redis } from "ioredis";

// Redis keys:
// - <partyId>: hash of { [discordId]: puuid, ..., updatedAt, guildId } -
//   who's in a Discord party's ARAM session right now.
// - watching-parties: set of party ids with a game watcher running, so
//   watchers can be resumed after a restart.
// - game:<partyId>: the party's in-progress game (JSON CurrentGame).
// - match:<matchId>: claim that a match is being tracked, so it's only
//   saved and posted once.
// - player:<discordId>: the party id the player was last added to, so a
//   presence without a party id keeps them in it (see tracking.ts).
export type PartyHash = Record<string, string>;

export interface Party {
  members: Record<string, string>; // discordId -> puuid
  updatedAt?: string;
  guildId?: string; // the server whose presence update last touched it
}

// A game a party was seen in by the spectator API, tracked until it ends.
export interface CurrentGame {
  matchId: string;
  puuids: string[]; // the party members who are in it
  guildId?: string;
  // From the spectator API. Optional: games recorded before these were
  // added don't have them.
  queueId?: number;
  startedAt?: number; // epoch ms
}

const RESERVED_FIELDS = new Set(["updatedAt", "guildId"]);
const WATCHING_KEY = "watching-parties";
// Claims and current games only need to outlast one game plus the wait for
// its match to be published; a day leaves plenty of margin.
const TTL_SECONDS = 24 * 60 * 60;
// Long enough to span a session's gaps between games.
const PLAYER_PARTY_TTL_SECONDS = 3 * 60 * 60;

export const parseParty = (hash: PartyHash): Party => ({
  members: Object.fromEntries(
    Object.entries(hash).filter(([key]) => !RESERVED_FIELDS.has(key)),
  ),
  updatedAt: hash.updatedAt,
  guildId: hash.guildId,
});

export function createPartyStore(
  redis: Pick<
    Redis,
    | "hset"
    | "hgetall"
    | "hdel"
    | "set"
    | "get"
    | "del"
    | "sadd"
    | "srem"
    | "smembers"
  >,
) {
  return {
    // Adds (or refreshes) a player in the party and bumps updatedAt.
    // Returns true if they weren't in it already.
    async addPlayer(
      partyId: string,
      discordId: string,
      puuid: string,
      guildId?: string,
    ): Promise<boolean> {
      const added = await redis.hset(partyId, {
        [discordId]: puuid,
        updatedAt: new Date().toISOString(),
        ...(guildId ? { guildId } : {}),
      });
      return added > 0;
    },

    // Returns true if they were in the party.
    removePlayer: async (
      partyId: string,
      discordId: string,
    ): Promise<boolean> => (await redis.hdel(partyId, discordId)) > 0,

    getParty: async (partyId: string): Promise<Party> =>
      parseParty(await redis.hgetall(partyId)),

    getPlayerParty: async (discordId: string): Promise<string | undefined> =>
      (await redis.get(`player:${discordId}`)) ?? undefined,

    // Refreshed on every ARAM presence update, so it lapses a few hours
    // after they stop playing rather than holding them in an old party.
    async setPlayerParty(discordId: string, partyId: string): Promise<void> {
      await redis.set(
        `player:${discordId}`,
        partyId,
        "EX",
        PLAYER_PARTY_TTL_SECONDS,
      );
    },

    // True only for the first caller per match (Redis SET NX), so a match
    // seen by two tracked parties is only saved and posted once.
    claimMatch: async (matchId: string): Promise<boolean> =>
      (await redis.set(`match:${matchId}`, "1", "EX", TTL_SECONDS, "NX")) ===
      "OK",

    async getCurrentGame(partyId: string): Promise<CurrentGame | null> {
      const json = await redis.get(`game:${partyId}`);
      return json ? (JSON.parse(json) as CurrentGame) : null;
    },

    async setCurrentGame(partyId: string, game: CurrentGame): Promise<void> {
      await redis.set(
        `game:${partyId}`,
        JSON.stringify(game),
        "EX",
        TTL_SECONDS,
      );
    },

    async clearCurrentGame(partyId: string): Promise<void> {
      await redis.del(`game:${partyId}`);
    },

    async markWatching(partyId: string): Promise<void> {
      await redis.sadd(WATCHING_KEY, partyId);
    },

    async unmarkWatching(partyId: string): Promise<void> {
      await redis.srem(WATCHING_KEY, partyId);
    },

    listWatching: (): Promise<string[]> => redis.smembers(WATCHING_KEY),
  };
}

export type PartyStore = ReturnType<typeof createPartyStore>;
