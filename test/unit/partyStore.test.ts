import { createPartyStore } from "../../src/features/games/partyStore.ts";

describe("partyStore", () => {
  const fakeRedis = () => ({
    hset: vi.fn(async () => 1),
    hgetall: vi.fn(async () => ({
      "discord-1": "puuid-1",
      updatedAt: "2026-10-02T18:00:00.000Z",
      guildId: "guild-1",
    })),
  });

  it("adds a player as discordId -> puuid and stamps updatedAt", async () => {
    vi.useFakeTimers({ now: new Date("2026-10-02T18:00:00.000Z") });
    const redis = fakeRedis();

    await createPartyStore(redis as never).addPlayer(
      "party-1",
      "discord-1",
      "puuid-1",
    );

    expect(redis.hset).toHaveBeenCalledWith("party-1", {
      "discord-1": "puuid-1",
      updatedAt: "2026-10-02T18:00:00.000Z",
    });
  });

  it("reads the party hash, splitting members from its own fields", async () => {
    const redis = fakeRedis();

    await expect(
      createPartyStore(redis as never).getParty("party-1"),
    ).resolves.toEqual({
      members: { "discord-1": "puuid-1" },
      updatedAt: "2026-10-02T18:00:00.000Z",
      guildId: "guild-1",
    });
    expect(redis.hgetall).toHaveBeenCalledWith("party-1");
  });

  it("remembers a player's party for 3 hours", async () => {
    const redis = {
      set: vi.fn(async () => "OK"),
      get: vi.fn(async () => null),
    };
    const store = createPartyStore(redis as never);

    await store.setPlayerParty("discord-1", "party-1");
    expect(redis.set).toHaveBeenCalledWith(
      "player:discord-1",
      "party-1",
      "EX",
      3 * 60 * 60,
    );
    await expect(store.getPlayerParty("discord-1")).resolves.toBeUndefined();
    expect(redis.get).toHaveBeenCalledWith("player:discord-1");
  });
});
