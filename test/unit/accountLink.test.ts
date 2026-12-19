import type { Message } from "discord.js";
import {
  linkRiotAccount,
  parseGameName,
  registerDiscordUser,
} from "../../src/features/accounts/accountLink.ts";
import link from "../../src/bot/commands/link.ts";
import type { BotContext } from "../../src/bot/types.ts";
import type { User } from "../../src/infra/db/schema.ts";
import { jsonResponse, silentLogger, stubFetch, testRiot } from "../helpers.ts";

const ALICE = { id: "discord-alice", username: "alice" };
const BOB = { id: "discord-bob", username: "bob" };

// An in-memory users table with the repo methods account linking uses.
function fakeUsers(rows: User[] = []) {
  const byDiscordId = new Map(rows.map((u) => [u.discordId, u]));
  const row = (u: Partial<User> & Pick<User, "discordId" | "discordName">) =>
    ({
      id: byDiscordId.size + 1,
      lolName: null,
      puuid: null,
      createdAt: null,
      ...byDiscordId.get(u.discordId),
      ...u,
    }) as User;
  return {
    rows: byDiscordId,
    saveDiscordUser: vi.fn(async ({ discordId, discordName }) => {
      const user = row({ discordId, discordName });
      byDiscordId.set(discordId, user);
      return user;
    }),
    upsertUser: vi.fn(async ({ discordId, discordName, lolName, puuid }) => {
      const user = row({ discordId, discordName, lolName, puuid });
      byDiscordId.set(discordId, user);
      return user;
    }),
    getUserByPuuid: vi.fn(
      async (puuid: string) =>
        [...byDiscordId.values()].find((u) => u.puuid === puuid) ?? null,
    ),
  };
}

const accountFound = (puuid = "puuid-alice") =>
  stubFetch(async () => jsonResponse({ puuid }));
const accountMissing = () =>
  stubFetch(async () => jsonResponse({}, 404, "Not Found"));

describe("parseGameName", () => {
  it.each([
    ["elementninjara", "elementninjara"],
    ["  Some Name  ", "Some Name"],
    ["Some Name#EUW", "Some Name"],
    ["Some Name#euw", "Some Name"],
  ])("reads %j as %j", (input, expected) => {
    expect(parseGameName(input)).toBe(expected);
  });

  it.each(["Some Name#NA1", "#EUW", "", "   "])("rejects %j", (input) => {
    expect(parseGameName(input)).toBeNull();
  });
});

describe("registerDiscordUser", () => {
  it("saves the Discord user without needing a League account", async () => {
    const users = fakeUsers();
    const user = await registerDiscordUser(ALICE, { users });
    expect(user).toMatchObject({ discordId: ALICE.id, puuid: null });
    expect(users.upsertUser).not.toHaveBeenCalled();
  });

  it("keeps a League account linked earlier", async () => {
    const users = fakeUsers();
    accountFound();
    await linkRiotAccount(ALICE, "Alice", { riot: testRiot(), users });
    const user = await registerDiscordUser(ALICE, { users });
    expect(user).toMatchObject({ puuid: "puuid-alice", lolName: "Alice#EUW" });
  });
});

describe("linkRiotAccount", () => {
  it("stores the PUUID and full Riot ID", async () => {
    const users = fakeUsers();
    accountFound();
    const result = await linkRiotAccount(ALICE, "Alice", {
      riot: testRiot(),
      users,
    });
    expect(result).toMatchObject({ status: "linked", riotId: "Alice#EUW" });
    expect(users.upsertUser).toHaveBeenCalledWith({
      discordId: ALICE.id,
      discordName: ALICE.username,
      lolName: "Alice#EUW",
      puuid: "puuid-alice",
    });
  });

  it("reports a name Riot doesn't know", async () => {
    const users = fakeUsers();
    accountMissing();
    const result = await linkRiotAccount(ALICE, "Nobody", {
      riot: testRiot(),
      users,
    });
    expect(result).toEqual({ status: "not_found", riotId: "Nobody#EUW" });
    expect(users.upsertUser).not.toHaveBeenCalled();
  });

  it("refuses an account another member has linked", async () => {
    const users = fakeUsers();
    accountFound();
    await linkRiotAccount(BOB, "Alice", { riot: testRiot(), users });
    const result = await linkRiotAccount(ALICE, "Alice", {
      riot: testRiot(),
      users,
    });
    expect(result).toEqual({ status: "taken", riotId: "Alice#EUW" });
  });

  it("lets a member link the same account again", async () => {
    const users = fakeUsers();
    accountFound();
    await linkRiotAccount(ALICE, "Alice", { riot: testRiot(), users });
    const result = await linkRiotAccount(ALICE, "Alice", {
      riot: testRiot(),
      users,
    });
    expect(result.status).toBe("linked");
  });

  it("passes on other Riot errors", async () => {
    stubFetch(async () => jsonResponse({}, 403, "Forbidden"));
    await expect(
      linkRiotAccount(ALICE, "Alice", { riot: testRiot(), users: fakeUsers() }),
    ).rejects.toThrow("403");
  });
});

describe("!link", () => {
  const run = async (args: string[], users = fakeUsers()) => {
    const reply = vi.fn(async () => undefined);
    const message = { author: ALICE, reply } as unknown as Message;
    const ctx = {
      riot: testRiot(),
      users,
      logger: silentLogger(),
    } as unknown as BotContext;
    await link.execute(message, args, ctx);
    const [{ content, allowedMentions }] = reply.mock.calls[0] as unknown as [
      { content: string; allowedMentions: unknown },
    ];
    return { content, allowedMentions, users };
  };

  it("shows usage without a name", async () => {
    const { content } = await run([]);
    expect(content).toContain("Usage: `!link <your game name>`");
  });

  it("refuses a non-EUW tag", async () => {
    const { content } = await run(["Alice#NA1"]);
    expect(content).toContain("Only EUW accounts are supported");
  });

  it("links a multi-word name", async () => {
    const fetchMock = accountFound();
    const { content, users } = await run(["Some", "Name"]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/Some%20Name/EUW");
    expect(content).toContain("Linked your League account **Some Name#EUW**");
    expect(users.rows.get(ALICE.id)?.puuid).toBe("puuid-alice");
  });

  it("says when the name isn't found, without pinging anyone", async () => {
    accountMissing();
    const { content, allowedMentions } = await run(["@everyone"]);
    expect(content).toContain("Couldn't find **@everyone#EUW**");
    expect(allowedMentions).toEqual({ parse: [] });
  });

  it("apologises when Riot fails", async () => {
    stubFetch(async () => jsonResponse({}, 500, "Server Error"));
    const { content } = await run(["Alice"]);
    expect(content).toBe("Couldn't link your account. Please try again later.");
  });
});
