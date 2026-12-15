import type { Presence } from "discord.js";
import {
  handleGameEnd,
  handleGameStart,
  MOCK_PARTY_ID,
} from "../../src/features/games/tracking.ts";
import type { PartyHash } from "../../src/features/games/partyStore.ts";
import { PUUID } from "../fixtures/riot.ts";
import { scenarios, stolenPenta } from "../fixtures/scenarios.ts";
import {
  emptyPresence,
  fakeRiot,
  jsonResponse,
  presenceWithParty,
  routesFor,
  stubFetch,
  trackingDeps,
  type RiotRoutes,
} from "../helpers.ts";

// Redis and the users table are in-memory fakes (see trackingDeps); Riot is
// the real client over a stubbed fetch.
let tracking: ReturnType<typeof trackingDeps>;
const withParty = (party: PartyHash) => {
  tracking = trackingDeps(party);
};

const PARTY_ID = "party-1234";
// What handleGameStart writes: discordId -> puuid, plus an ISO timestamp.
const LOBBY_JOINED_AT = "2026-10-02T18:00:00.000Z";
const partyHash = (...puuids: string[]): Record<string, string> => ({
  ...Object.fromEntries(puuids.map((p) => [`discord-${p}`, p])),
  updatedAt: LOBBY_JOINED_AT,
});

const notFound = () => jsonResponse({}, 404, "Not Found");
const live = () => jsonResponse({ gameId: 7000000004 });

let fetchMock: ReturnType<typeof stubFetch>;
const useRiot = (routes: RiotRoutes) => {
  fetchMock = stubFetch(fakeRiot(routes));
};
const calledUrls = (): string[] => fetchMock.mock.calls.map(([u]) => String(u));
const urlsMatching = (part: string) =>
  calledUrls().filter((u) => u.includes(part));

// Only fake setTimeout and Date: faking setImmediate/nextTick/microtasks
// stalls Response.json() inside fetchJSON.
const useFakeClock = () =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

const endGame = (partyId: string | undefined = PARTY_ID) =>
  handleGameEnd(presenceWithParty(partyId), emptyPresence, tracking.deps);

describe("handleGameEnd - full flow per scenario", () => {
  // Every match scenario, driven from the party hash in Redis through to
  // the computed results, with Riot's endpoints answered by fixtures.
  for (const scenario of scenarios) {
    const test = scenario.knownBug ? it.fails : it;
    test(scenario.name, async () => {
      withParty(partyHash(...scenario.trackedPuuids));
      useRiot(routesFor(scenario));

      await expect(endGame()).resolves.toEqual(scenario.expected);
    });
  }
});

describe("handleGameEnd", () => {
  it("looks up the party, confirms the game is over, then fetches ids, timeline and match in order", async () => {
    withParty(partyHash(PUUID.alice, PUUID.bob));
    useRiot(routesFor(stolenPenta));

    await endGame();

    expect(tracking.getParty).toHaveBeenCalledWith(PARTY_ID);
    const urls = calledUrls();
    expect(urls).toHaveLength(4);
    expect(urls[0]).toMatch(
      new RegExp(`/active-games/by-summoner/${PUUID.alice}$`),
    );
    expect(urls[0]).toMatch(/^https:\/\/euw1\.api\.riotgames\.com/);
    expect(urls[1]).toContain(
      `/by-puuid/${PUUID.alice}/ids?start=0&count=1&queue=450`,
    );
    expect(urls[2]).toMatch(
      new RegExp(`/matches/${stolenPenta.matchId}/timeline$`),
    );
    expect(urls[3]).toMatch(new RegExp(`/matches/${stolenPenta.matchId}$`));
  });

  it.each([
    ["a presence with no party", presenceWithParty(undefined)],
    ["a presence with no activities", emptyPresence],
  ])("falls back to MOCK_PARTY_ID for %s", async (_, presence) => {
    withParty(partyHash(PUUID.alice));
    useRiot(routesFor(stolenPenta));

    await handleGameEnd(presence, emptyPresence, tracking.deps);

    expect(tracking.getParty).toHaveBeenCalledWith(MOCK_PARTY_ID);
  });

  it("stops when Riot has no match id yet (e.g. a custom game)", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({ ...routesFor(stolenPenta), matchIds: jsonResponse([]) });

    await expect(endGame()).resolves.toBeUndefined();
    expect(urlsMatching("/timeline")).toHaveLength(0);
  });

  it("surfaces an expired API key from the match-ids lookup", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({
      ...routesFor(stolenPenta),
      matchIds: jsonResponse({}, 403, "Forbidden"),
    });

    await expect(endGame()).rejects.toMatchObject({ status: 403 });
  });

  it("surfaces a failed timeline fetch", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({
      ...routesFor(stolenPenta),
      timeline: jsonResponse({}, 503, "Service Unavailable"),
    });

    await expect(endGame()).rejects.toMatchObject({ status: 503 });
  });
});

describe("handleGameEnd - spectator retries", () => {
  beforeEach(() => {
    useFakeClock();
    withParty(partyHash(PUUID.alice, PUUID.bob));
  });

  // Starts handleGameEnd and reports how many times spectator was hit
  // after each clock advance.
  async function spectatorCallsAfter(...advancesMs: number[]) {
    const pending = endGame();
    pending.catch(() => {}); // asserted separately where it matters
    const counts: number[] = [];
    for (const ms of advancesMs) {
      await vi.advanceTimersByTimeAsync(ms);
      counts.push(urlsMatching("/spectator/").length);
    }
    return { pending, counts };
  }

  it("honours Retry-After on a 429", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [
        () =>
          jsonResponse({}, 429, "Too Many Requests", { "Retry-After": "12" }),
        notFound,
      ],
    });

    const { pending, counts } = await spectatorCallsAfter(0, 11_999, 1);
    expect(counts).toEqual([1, 1, 2]);
    await expect(pending).resolves.toEqual(stolenPenta.expected);
  });

  it("waits 30s on a 429 without Retry-After", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [() => jsonResponse({}, 429, "Too Many Requests"), notFound],
    });

    const { pending, counts } = await spectatorCallsAfter(0, 29_999, 1);
    expect(counts).toEqual([1, 1, 2]);
    await pending;
  });

  it("backs off exponentially on 5xx (5s, 10s, ...)", async () => {
    const unavailable = () => jsonResponse({}, 503, "Service Unavailable");
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [unavailable, unavailable, notFound],
    });

    const { pending, counts } = await spectatorCallsAfter(0, 5_000, 9_999, 1);
    expect(counts).toEqual([1, 2, 2, 3]);
    await expect(pending).resolves.toEqual(stolenPenta.expected);
  });

  it("gives up after 5 minutes of errors and never asks for the match", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [() => jsonResponse({}, 500, "Internal Server Error")],
    });

    const pending = endGame();
    const assertion = expect(pending).rejects.toMatchObject({ status: 500 });
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    await assertion;
    // 0s, 5s, 15s, 35s, 75s, 155s - next wait would pass the 5 minute cap.
    expect(urlsMatching("/spectator/")).toHaveLength(6);
    expect(urlsMatching("/ids?")).toHaveLength(0);
  });
});

describe("handleGameEnd - known bugs", () => {
  it.fails(
    "keeps polling while the spectator API says the game is still live " +
      "[withRetry only retries on throw - a 200 returns true and carries on]",
    async () => {
      useFakeClock();
      withParty(partyHash(PUUID.alice));
      useRiot({ ...routesFor(stolenPenta), spectator: [live, notFound] });

      const pending = endGame();
      await vi.advanceTimersByTimeAsync(0);
      expect(urlsMatching("/ids?")).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(60_000);
      await pending;
      expect(urlsMatching("/spectator/")).toHaveLength(2);
    },
  );

  it.fails(
    "only looks for matches started after the lobby was joined " +
      "[updatedAt is an ISO string, so Number() gives NaN and startTime is dropped]",
    async () => {
      withParty(partyHash(PUUID.alice));
      useRiot(routesFor(stolenPenta));

      await endGame();

      const startTime = Date.parse(LOBBY_JOINED_AT) / 1000;
      expect(urlsMatching("/ids?")[0]).toContain(`&startTime=${startTime}`);
    },
  );

  it.fails(
    "does nothing for a party Redis has no players for " +
      "[playerPuuids[0] is undefined and gets sent to Riot as 'undefined']",
    async () => {
      withParty({});
      useRiot(routesFor(stolenPenta));

      await expect(endGame()).resolves.toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe("handleGameStart", () => {
  const ALICE_DISCORD_ID = "discord-alice";
  const enterLobby = (userId: string, partyId?: string) =>
    ({
      ...presenceWithParty(partyId),
      userId,
      user: { username: userId },
    }) as unknown as Presence;

  it("adds a tracked player to their party", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });

    await handleGameStart(
      enterLobby(ALICE_DISCORD_ID, PARTY_ID),
      tracking.deps,
    );

    expect(tracking.addPlayer).toHaveBeenCalledWith(
      PARTY_ID,
      ALICE_DISCORD_ID,
      PUUID.alice,
    );
  });

  it("falls back to MOCK_PARTY_ID when the presence has no party", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });

    await handleGameStart(enterLobby(ALICE_DISCORD_ID), tracking.deps);

    expect(tracking.addPlayer).toHaveBeenCalledWith(
      MOCK_PARTY_ID,
      ALICE_DISCORD_ID,
      PUUID.alice,
    );
  });

  it("ignores players who haven't linked a League account", async () => {
    tracking = trackingDeps();

    await handleGameStart(
      enterLobby("discord-stranger", PARTY_ID),
      tracking.deps,
    );

    expect(tracking.addPlayer).not.toHaveBeenCalled();
  });

  it("logs and carries on when Redis is unavailable", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });
    tracking.addPlayer.mockRejectedValue(new Error("ECONNREFUSED"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      handleGameStart(enterLobby(ALICE_DISCORD_ID, PARTY_ID), tracking.deps),
    ).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith(
      `Failed to confirm active game for ${ALICE_DISCORD_ID}`,
      expect.any(Error),
    );
  });
});
