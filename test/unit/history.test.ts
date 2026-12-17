import type { Message } from "discord.js";
import history from "../../src/bot/commands/history.ts";
import type { BotContext } from "../../src/bot/types.ts";
import { PUUID, makeMatch } from "../fixtures/riot.ts";
import { jsonResponse, silentLogger, stubFetch, testRiot } from "../helpers.ts";

// Alice is participant 3 in both matches; participant 1 has very different
// numbers so summing participants[0] would be caught.
const MATCHES: Record<string, ReturnType<typeof makeMatch>> = {
  EUW1_2: makeMatch({
    1: { kills: 20, deaths: 0, assists: 20 },
    3: { puuid: PUUID.alice, kills: 5, deaths: 3, assists: 10 },
  }),
  EUW1_1: makeMatch({
    1: { kills: 30, deaths: 1, assists: 30 },
    3: { puuid: PUUID.alice, kills: 2, deaths: 7, assists: 4 },
  }),
};

// Answers match-v5 from MATCHES and records the most requests in flight
// at once.
function stubMatchV5() {
  let inFlight = 0;
  const stats = { maxInFlight: 0 };
  const fetchMock = stubFetch(async (input) => {
    inFlight++;
    stats.maxInFlight = Math.max(stats.maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    const url = String(input);
    if (url.includes("/ids?")) return jsonResponse(Object.keys(MATCHES));
    const matchId = url.slice(url.lastIndexOf("/") + 1);
    return jsonResponse(MATCHES[matchId]);
  });
  return { fetchMock, stats };
}

function run() {
  const edit = vi.fn(async (_content: string) => {});
  const message = {
    author: { id: "discord-alice" },
    mentions: { users: { first: () => undefined } },
    reply: vi.fn(async () => ({ edit })),
  } as unknown as Message;
  const ctx = {
    riot: testRiot(),
    users: {
      getUserByDiscordId: vi.fn(async () => ({
        discordId: "discord-alice",
        puuid: PUUID.alice,
      })),
    },
    logger: silentLogger(),
  } as unknown as BotContext;
  return { done: history.execute(message, [], ctx), edit };
}

describe("!history", () => {
  it("sums the requested player's K/D/A, not participants[0]'s", async () => {
    stubMatchV5();
    const { done, edit } = run();
    await done;
    expect(edit).toHaveBeenCalledWith("Match Results (ARAM): 7/10/14");
  });

  it("asks for normal ARAM only and makes one Riot request at a time", async () => {
    const { fetchMock, stats } = stubMatchV5();
    await run().done;
    const idCalls = fetchMock.mock.calls
      .map(([u]) => String(u))
      .filter((u) => u.includes("/ids?"));
    expect(idCalls).toHaveLength(1);
    expect(idCalls[0]).toMatch(/&queue=450$/);
    expect(stats.maxInFlight).toBe(1);
  });

  it("skips a match the player is not in", async () => {
    MATCHES.EUW1_3 = makeMatch();
    try {
      stubMatchV5();
      const { done, edit } = run();
      await done;
      expect(edit).toHaveBeenCalledWith("Match Results (ARAM): 7/10/14");
    } finally {
      delete MATCHES.EUW1_3;
    }
  });
});
