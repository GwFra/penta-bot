import type { Presence } from "discord.js";
import {
  handleEnterAram,
  handleLeaveAram,
  MOCK_PARTY_ID,
} from "../../src/features/games/tracking.ts";
import { processMatch } from "../../src/features/games/matchResults.ts";
import { createGameWatchers } from "../../src/features/games/watcher.ts";
import type { PartyHash } from "../../src/features/games/partyStore.ts";
import { PUUID } from "../fixtures/riot.ts";
import { scenarios, stolenPenta } from "../fixtures/scenarios.ts";
import {
  activeGameFor,
  emptyPresence,
  fakeRiot,
  jsonResponse,
  partyHash,
  presenceWithParty,
  routesFor,
  runUntilSettled,
  stubFetch,
  trackingDeps,
  useFakeClock,
  type RiotRoutes,
} from "../helpers.ts";

// Redis and the users table are in-memory fakes (see trackingDeps); Riot is
// the real client over a stubbed fetch.
let tracking: ReturnType<typeof trackingDeps>;
const withParty = (party: PartyHash) => {
  tracking = trackingDeps(party);
};

const PARTY_ID = "party-1234";

const notFound = () => jsonResponse({}, 404, "Not Found");
const live = () => jsonResponse(activeGameFor(stolenPenta));

let fetchMock: ReturnType<typeof stubFetch>;
const useRiot = (routes: RiotRoutes) => {
  fetchMock = stubFetch(fakeRiot(routes));
};
const calledUrls = (): string[] => fetchMock.mock.calls.map(([u]) => String(u));
const urlsMatching = (part: string) =>
  calledUrls().filter((u) => u.includes(part));

const watchParty = () => createGameWatchers(tracking.deps).watch(PARTY_ID);

describe("watching a party - full flow per scenario", () => {
  // Every match scenario, driven from the party hash in Redis through the
  // spectator API (live, then over) to the computed results, with Riot's
  // endpoints answered by fixtures.
  for (const scenario of scenarios) {
    const test = scenario.knownBug ? it.fails : it;
    test(scenario.name, async () => {
      useFakeClock();
      withParty(partyHash(...scenario.trackedPuuids));
      useRiot(routesFor(scenario));

      await expect(runUntilSettled(watchParty())).resolves.toEqual([
        scenario.expected,
      ]);
    });
  }
});

describe("watching a party", () => {
  beforeEach(() => useFakeClock());

  it("polls spectator until the game is over, then fetches the match and its timeline", async () => {
    withParty(partyHash(PUUID.alice, PUUID.bob));
    useRiot(routesFor(stolenPenta));

    const watching = watchParty();
    await vi.advanceTimersByTimeAsync(30_000);

    const urls = calledUrls();
    expect(urls).toHaveLength(4);
    for (const url of urls.slice(0, 2)) {
      expect(url).toMatch(/^https:\/\/euw1\.api\.riotgames\.com/);
      expect(url).toMatch(
        new RegExp(`/active-games/by-summoner/${PUUID.alice}$`),
      );
    }
    expect(urls[2]).toMatch(new RegExp(`/matches/${stolenPenta.matchId}$`));
    expect(urls[3]).toMatch(
      new RegExp(`/matches/${stolenPenta.matchId}/timeline$`),
    );
    await runUntilSettled(watching);
  });

  it("keeps polling while the spectator API says the game is still live", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({ ...routesFor(stolenPenta), spectator: [live, live, notFound] });

    const watching = watchParty();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(urlsMatching("/spectator/")).toHaveLength(2);
    expect(urlsMatching("/matches/")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(urlsMatching("/spectator/")).toHaveLength(3);
    expect(urlsMatching("/matches/")).toHaveLength(2);
    await runUntilSettled(watching);
  });

  it("uses the spectator's gameId as the match id", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot(routesFor(stolenPenta));

    await runUntilSettled(watchParty());

    expect(urlsMatching("/ids?")).toHaveLength(0);
    expect(urlsMatching(`/matches/${stolenPenta.matchId}`)).toHaveLength(2);
  });

  it("does nothing for a party Redis has no players for", async () => {
    withParty({});
    useRiot(routesFor(stolenPenta));

    await expect(watchParty()).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("watching a party - spectator retries", () => {
  beforeEach(() => {
    useFakeClock();
    withParty(partyHash(PUUID.alice, PUUID.bob));
  });

  // Starts the watcher and reports how many times spectator was hit after
  // each clock advance.
  async function spectatorCallsAfter(...advancesMs: number[]) {
    const watching = watchParty();
    const counts: number[] = [];
    for (const ms of advancesMs) {
      await vi.advanceTimersByTimeAsync(ms);
      counts.push(urlsMatching("/spectator/").length);
    }
    return { watching, counts };
  }

  it("honours Retry-After on a 429", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [
        () =>
          jsonResponse({}, 429, "Too Many Requests", { "Retry-After": "12" }),
        live,
        notFound,
      ],
    });

    const { watching, counts } = await spectatorCallsAfter(0, 11_999, 1);
    expect(counts).toEqual([1, 1, 2]);
    await expect(runUntilSettled(watching)).resolves.toEqual([
      stolenPenta.expected,
    ]);
  });

  it("waits 30s on a 429 without Retry-After", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [
        () => jsonResponse({}, 429, "Too Many Requests"),
        live,
        notFound,
      ],
    });

    const { watching, counts } = await spectatorCallsAfter(0, 29_999, 1);
    expect(counts).toEqual([1, 1, 2]);
    await runUntilSettled(watching);
  });

  it("backs off exponentially on 5xx (5s, 10s, ...)", async () => {
    const unavailable = () => jsonResponse({}, 503, "Service Unavailable");
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [unavailable, unavailable, live, notFound],
    });

    const { watching, counts } = await spectatorCallsAfter(0, 5_000, 9_999, 1);
    expect(counts).toEqual([1, 2, 2, 3]);
    await expect(runUntilSettled(watching)).resolves.toEqual([
      stolenPenta.expected,
    ]);
  });

  it("logs and keeps watching after 5 minutes of errors, never asking for a match", async () => {
    useRiot({
      ...routesFor(stolenPenta),
      spectator: [() => jsonResponse({}, 500, "Internal Server Error")],
    });
    const errorLog = vi.spyOn(tracking.logger, "error");

    const { watching, counts } = await spectatorCallsAfter(155_000, 30_000);
    // 0s, 5s, 15s, 35s, 75s, 155s - the next wait would pass the 5 minute
    // cap, so that check fails; the next poll starts 30s later.
    expect(counts).toEqual([6, 7]);
    expect(errorLog).toHaveBeenCalledWith(
      "Failed to check party {partyId}'s game, retrying",
      { err: expect.objectContaining({ status: 500 }) },
    );
    expect(urlsMatching("/matches/")).toHaveLength(0);
    await expect(runUntilSettled(watching)).resolves.toEqual([]);
  });
});

describe("processMatch", () => {
  const process = () =>
    processMatch(
      stolenPenta.matchId,
      stolenPenta.trackedPuuids,
      undefined,
      tracking.deps,
    );

  it("gives up when match-v5 hasn't published the match within 10 minutes", async () => {
    useFakeClock();
    withParty(partyHash(PUUID.alice));
    useRiot({ ...routesFor(stolenPenta), match: notFound() });

    await expect(runUntilSettled(process())).resolves.toBeUndefined();
    expect(urlsMatching("/timeline")).toHaveLength(0);
  });

  it("surfaces an expired API key from match-v5", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({
      ...routesFor(stolenPenta),
      match: jsonResponse({}, 403, "Forbidden"),
    });

    await expect(process()).rejects.toMatchObject({ status: 403 });
  });

  it("surfaces a failed timeline fetch", async () => {
    withParty(partyHash(PUUID.alice));
    useRiot({
      ...routesFor(stolenPenta),
      timeline: jsonResponse({}, 503, "Service Unavailable"),
    });

    await expect(process()).rejects.toMatchObject({ status: 503 });
  });
});

describe("handleLeaveAram", () => {
  it.each([
    ["a presence with no party", presenceWithParty(undefined)],
    ["a presence with no activities", emptyPresence],
  ])("falls back to MOCK_PARTY_ID for %s", async (_, presence) => {
    withParty(partyHash(PUUID.alice));

    await handleLeaveAram(
      { ...presence, userId: `discord-${PUUID.alice}` } as Presence,
      tracking.deps,
    );

    expect(tracking.parties.removePlayer).toHaveBeenCalledWith(
      MOCK_PARTY_ID,
      `discord-${PUUID.alice}`,
    );
  });
});

describe("handleEnterAram", () => {
  const ALICE_DISCORD_ID = "discord-alice";
  const enterLobby = (userId: string, partyId?: string) =>
    ({
      ...presenceWithParty(partyId),
      userId,
      user: { username: userId },
    }) as unknown as Presence;

  it("adds a tracked player to their party and watches it", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });

    await handleEnterAram(
      enterLobby(ALICE_DISCORD_ID, PARTY_ID),
      tracking.deps,
    );

    expect(tracking.parties.addPlayer).toHaveBeenCalledWith(
      PARTY_ID,
      ALICE_DISCORD_ID,
      PUUID.alice,
      undefined,
    );
    expect(tracking.watch).toHaveBeenCalledWith(PARTY_ID);
  });

  it("falls back to MOCK_PARTY_ID when the presence has no party", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });

    await handleEnterAram(enterLobby(ALICE_DISCORD_ID), tracking.deps);

    expect(tracking.parties.addPlayer).toHaveBeenCalledWith(
      MOCK_PARTY_ID,
      ALICE_DISCORD_ID,
      PUUID.alice,
      undefined,
    );
  });

  it("ignores players who haven't linked a League account", async () => {
    tracking = trackingDeps();

    await handleEnterAram(
      enterLobby("discord-stranger", PARTY_ID),
      tracking.deps,
    );

    expect(tracking.parties.addPlayer).not.toHaveBeenCalled();
    expect(tracking.watch).not.toHaveBeenCalled();
  });

  it("logs and carries on when Redis is unavailable", async () => {
    tracking = trackingDeps({}, { [ALICE_DISCORD_ID]: PUUID.alice });
    vi.mocked(tracking.parties.addPlayer).mockRejectedValue(
      new Error("ECONNREFUSED"),
    );
    const errorLog = vi.spyOn(tracking.logger, "error");

    await expect(
      handleEnterAram(enterLobby(ALICE_DISCORD_ID, PARTY_ID), tracking.deps),
    ).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith(
      "Failed to add {username} to party {partyId}",
      { err: expect.any(Error) },
    );
  });
});
