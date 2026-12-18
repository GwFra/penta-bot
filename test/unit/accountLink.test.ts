import { linkLeagueAccount } from "../../src/features/accounts/accountLink.ts";

describe("linkLeagueAccount", () => {
  it("looks the connection's name up and stores the full Riot ID", async () => {
    const getAccountByRiotId = vi.fn(async () => ({ puuid: "puuid-alice" }));
    const upsertUser = vi.fn(async (input: object) => ({ id: 1, ...input }));

    await linkLeagueAccount(
      { id: "discord-alice", username: "alice" },
      [
        { type: "twitch", name: "alice_tv", id: "1", verified: true },
        { type: "leagueoflegends", name: "Some Name", id: "2", verified: true },
      ],
      {
        riot: { getAccountByRiotId },
        users: { upsertUser } as never,
      },
    );

    expect(getAccountByRiotId).toHaveBeenCalledWith("Some Name");
    expect(upsertUser).toHaveBeenCalledWith({
      discordId: "discord-alice",
      discordName: "alice",
      lolName: "Some Name#EUW",
      puuid: "puuid-alice",
    });
  });

  it("returns null without a League connection", async () => {
    const getAccountByRiotId = vi.fn();
    await expect(
      linkLeagueAccount({ id: "1", username: "a" }, [], {
        riot: { getAccountByRiotId },
        users: { upsertUser: vi.fn() },
      }),
    ).resolves.toBeNull();
    expect(getAccountByRiotId).not.toHaveBeenCalled();
  });
});
