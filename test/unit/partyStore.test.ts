import { createPartyStore } from "../../src/features/games/partyStore.ts";

describe("partyStore", () => {
  const fakeRedis = () => ({
    hset: vi.fn(async () => 1),
    hgetall: vi.fn(async () => ({ "discord-1": "puuid-1" })),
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

  it("reads the whole party hash", async () => {
    const redis = fakeRedis();

    await expect(
      createPartyStore(redis as never).getParty("party-1"),
    ).resolves.toEqual({ "discord-1": "puuid-1" });
    expect(redis.hgetall).toHaveBeenCalledWith("party-1");
  });
});
