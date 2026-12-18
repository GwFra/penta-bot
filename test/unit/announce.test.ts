import type { Client } from "discord.js";
import { createAnnouncer } from "../../src/bot/announce.ts";
import type { GuildSettings } from "../../src/infra/db/schema.ts";
import { silentLogger } from "../helpers.ts";

const GUILD_ID = "guild-1";

// A text channel; `canSend` is whether the bot has View Channel and Send
// Messages there.
const channel = (id: string, canSend = true) => ({
  id,
  name: id,
  isSendable: () => true,
  permissionsFor: () => ({ has: () => canSend }),
  send: vi.fn(async () => ({})),
});
type FakeChannel = ReturnType<typeof channel>;

function setup({
  channels = [] as FakeChannel[],
  systemChannel = null as FakeChannel | null,
  resultsChannelId = null as string | null,
  settingsError = false,
} = {}) {
  const guild = {
    id: GUILD_ID,
    members: { me: { id: "bot" } },
    channels: { cache: new Map(channels.map((c) => [c.id, c])) },
    systemChannel,
  };
  const client = {
    guilds: { cache: new Map([[GUILD_ID, guild]]) },
  } as unknown as Client;
  const get = vi.fn(async (): Promise<GuildSettings | null> => {
    if (settingsError) throw new Error("db down");
    return resultsChannelId
      ? {
          guildId: GUILD_ID,
          resultsChannelId,
          timezone: "Europe/London",
          dashboardShareToken: null,
          createdAt: null,
        }
      : null;
  });
  const logger = silentLogger();
  const warn = vi.fn();
  vi.spyOn(logger, "child").mockReturnValue(
    Object.assign(Object.create(logger), { warn }),
  );
  return { announce: createAnnouncer(client, { get }, logger), warn };
}

describe("createAnnouncer", () => {
  it("posts in the configured results channel", async () => {
    const results = channel("results");
    const system = channel("system");
    const { announce } = setup({
      channels: [results],
      systemChannel: system,
      resultsChannelId: "results",
    });

    await announce(GUILD_ID, "gg");

    expect(results.send).toHaveBeenCalledWith({
      content: "gg",
      allowedMentions: { parse: [] },
    });
    expect(system.send).not.toHaveBeenCalled();
  });

  it("uses the system channel when none is configured", async () => {
    const system = channel("system");
    const { announce } = setup({ systemChannel: system });

    await announce(GUILD_ID, "gg");

    expect(system.send).toHaveBeenCalledOnce();
  });

  it("falls back to the system channel when it can't post in the configured one", async () => {
    const results = channel("results", false);
    const system = channel("system");
    const { announce, warn } = setup({
      channels: [results],
      systemChannel: system,
      resultsChannelId: "results",
    });

    await announce(GUILD_ID, "gg");

    expect(results.send).not.toHaveBeenCalled();
    expect(system.send).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Can't post in results channel"),
      { channelId: "results" },
    );
  });

  it("falls back to the system channel when the configured one was deleted", async () => {
    const system = channel("system");
    const { announce } = setup({
      systemChannel: system,
      resultsChannelId: "deleted",
    });

    await announce(GUILD_ID, "gg");

    expect(system.send).toHaveBeenCalledOnce();
  });

  it("falls back to the system channel when settings can't be read", async () => {
    const system = channel("system");
    const { announce } = setup({ systemChannel: system, settingsError: true });

    await announce(GUILD_ID, "gg");

    expect(system.send).toHaveBeenCalledOnce();
  });

  it("skips with a warning when there is no system channel", async () => {
    const { announce, warn } = setup();

    await announce(GUILD_ID, "gg");

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("no channel to post results in"),
    );
  });

  it("skips with a warning when it can't post in either channel", async () => {
    const results = channel("results", false);
    const system = channel("system", false);
    const { announce, warn } = setup({
      channels: [results],
      systemChannel: system,
      resultsChannelId: "results",
    });

    await announce(GUILD_ID, "gg");

    expect(results.send).not.toHaveBeenCalled();
    expect(system.send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenLastCalledWith(
      expect.stringContaining("no channel to post results in"),
    );
  });

  it("skips an unknown server", async () => {
    const { announce, warn } = setup();

    await announce("other-guild", "gg");

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("unknown"));
  });
});
