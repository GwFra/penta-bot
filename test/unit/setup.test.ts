import type { Message } from "discord.js";
import setup from "../../src/bot/commands/setup.ts";
import type { BotContext } from "../../src/bot/types.ts";
import { silentLogger } from "../helpers.ts";

const guild = { id: "guild-1", members: { me: { id: "bot" } } };

const channel = (canSend = true, inGuild = guild) => ({
  id: "results",
  name: "results",
  guild: inGuild,
  isSendable: () => true,
  permissionsFor: () => ({ has: () => canSend }),
  toString: () => "<#results>",
});

// Leaving `mentioned` out mentions a channel the bot can post in; pass
// undefined to mention none.
function run(opts: { manageGuild?: boolean; mentioned?: unknown } = {}) {
  const { manageGuild = true } = opts;
  const mentioned = "mentioned" in opts ? opts.mentioned : channel();
  const reply = vi.fn(async (_content: string) => ({}));
  const message = {
    guild,
    member: { permissions: { has: () => manageGuild } },
    author: { id: "discord-alice" },
    mentions: { channels: { first: () => mentioned } },
    reply,
  } as unknown as Message;
  const setResultsChannel = vi.fn(async () => {});
  const ctx = {
    guildSettings: { setResultsChannel },
    logger: silentLogger(),
  } as unknown as BotContext;
  return {
    done: setup.execute(message, ["<#results>"], ctx),
    reply,
    setResultsChannel,
  };
}

describe("!setup", () => {
  it("saves the mentioned channel", async () => {
    const { done, reply, setResultsChannel } = run();
    await done;
    expect(setResultsChannel).toHaveBeenCalledWith("guild-1", "results");
    expect(reply).toHaveBeenCalledWith(
      "Match results will be posted in <#results>.",
    );
  });

  it("refuses members without Manage Server", async () => {
    const { done, reply, setResultsChannel } = run({ manageGuild: false });
    await done;
    expect(setResultsChannel).not.toHaveBeenCalled();
    expect(reply.mock.calls[0][0]).toContain("Manage Server");
  });

  it("asks for a channel when none is mentioned", async () => {
    const { done, reply, setResultsChannel } = run({ mentioned: undefined });
    await done;
    expect(setResultsChannel).not.toHaveBeenCalled();
    expect(reply.mock.calls[0][0]).toContain("Usage");
  });

  it("refuses a channel in another server", async () => {
    const { done, setResultsChannel } = run({
      mentioned: channel(true, { id: "other", members: guild.members }),
    });
    await done;
    expect(setResultsChannel).not.toHaveBeenCalled();
  });

  it("refuses a channel the bot can't post in", async () => {
    const { done, reply, setResultsChannel } = run({
      mentioned: channel(false),
    });
    await done;
    expect(setResultsChannel).not.toHaveBeenCalled();
    expect(reply.mock.calls[0][0]).toContain("can't send messages");
  });
});
