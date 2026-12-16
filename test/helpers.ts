import type { Presence } from "discord.js";
import winston from "winston";
import { createRiotClient } from "../src/riot/client.ts";
import type { GameTrackingDeps } from "../src/features/games/tracking.ts";
import type { MatchDeps } from "../src/features/games/matchResults.ts";
import {
  parseParty,
  type CurrentGame,
  type PartyHash,
  type PartyStore,
} from "../src/features/games/partyStore.ts";
import type { WatcherDeps } from "../src/features/games/watcher.ts";
import type { MatchResultSummary } from "../src/features/pentas/analysis.ts";
import type { ActiveGame } from "../src/riot/types.ts";
import type { User } from "../src/infra/db/schema.ts";
import type { Scenario } from "./fixtures/scenarios.ts";

export const TEST_API_KEY = "test-key";
export const TEST_REGIONAL_URL = "https://europe.api.riotgames.com";

// Discards everything; spy on its methods to assert on what was logged.
export const silentLogger = () => winston.createLogger({ silent: true });

// A real Riot client pointed at fetch - pair with stubFetch / fakeRiot.
export const testRiot = () =>
  createRiotClient({
    apiKey: TEST_API_KEY,
    regionalBaseUrl: TEST_REGIONAL_URL,
    logger: silentLogger(),
  });

// When the party's players joined the lobby - what addPlayer writes as the
// hash's updatedAt.
export const LOBBY_JOINED_AT = "2026-10-02T18:00:00.000Z";

// A party hash as addPlayer writes it: discordId -> puuid for each player,
// plus updatedAt.
export const partyHash = (...puuids: string[]): PartyHash => ({
  ...Object.fromEntries(puuids.map((p) => [`discord-${p}`, p])),
  updatedAt: LOBBY_JOINED_AT,
});

// Dependencies for features/games (tracking, watcher, matchResults), all in
// memory apart from the real Riot client over the stubbed fetch:
// - a party store behaving like the Redis one: `party` is the hash for
//   every party id, and addPlayer / removePlayer change it; claimMatch says
//   yes once per match (SET NX); current games, each player's remembered
//   party and the watched set are kept;
// - a users table holding everyone in the party plus `trackedUsers`
//   (discordId -> puuid) - only linked users ever get into a party;
// - mocks for saving stats, posting results and starting a watcher.
export function trackingDeps(
  party: PartyHash = {},
  trackedUsers: Record<string, string> = {},
) {
  const claimed = new Set<string>();
  const currentGames = new Map<string, CurrentGame>();
  const watching = new Set<string>();
  const playerParties = new Map<string, string>(); // discordId -> partyId
  const parties: PartyStore = {
    addPlayer: vi.fn(
      async (
        _partyId: string,
        discordId: string,
        puuid: string,
        guildId?: string,
      ) => {
        const joined = !(discordId in party);
        party[discordId] = puuid;
        party.updatedAt = LOBBY_JOINED_AT;
        if (guildId) party.guildId = guildId;
        return joined;
      },
    ),
    removePlayer: vi.fn(async (_partyId: string, discordId: string) => {
      const wasInParty = discordId in party;
      delete party[discordId];
      return wasInParty;
    }),
    getParty: vi.fn(async (_partyId: string) => parseParty({ ...party })),
    getPlayerParty: vi.fn(async (discordId: string) =>
      playerParties.get(discordId),
    ),
    setPlayerParty: vi.fn(async (discordId: string, partyId: string) => {
      playerParties.set(discordId, partyId);
    }),
    claimMatch: vi.fn(async (matchId: string) => {
      if (claimed.has(matchId)) return false;
      claimed.add(matchId);
      return true;
    }),
    getCurrentGame: vi.fn(
      async (partyId: string) => currentGames.get(partyId) ?? null,
    ),
    setCurrentGame: vi.fn(async (partyId: string, game: CurrentGame) => {
      currentGames.set(partyId, game);
    }),
    clearCurrentGame: vi.fn(async (partyId: string) => {
      currentGames.delete(partyId);
    }),
    markWatching: vi.fn(async (partyId: string) => {
      watching.add(partyId);
    }),
    unmarkWatching: vi.fn(async (partyId: string) => {
      watching.delete(partyId);
    }),
    listWatching: vi.fn(async () => [...watching]),
  };

  const { members } = parseParty(party);
  const userRows: User[] = Object.entries({ ...members, ...trackedUsers }).map(
    ([discordId, puuid], i) => ({
      id: i + 1,
      discordId,
      discordName: discordId,
      lolName: null,
      puuid,
      createdAt: null,
    }),
  );
  const getUserByDiscordId = vi.fn(
    async (discordId: string) =>
      userRows.find((u) => u.discordId === discordId) ?? null,
  );
  const getUserByPuuid = vi.fn(
    async (puuid: string) => userRows.find((u) => u.puuid === puuid) ?? null,
  );

  const saveMatchStats = vi.fn(
    async (_input: Parameters<MatchDeps["stats"]["saveMatchStats"]>[0]) => {},
  );
  const announce = vi.fn(
    async (
      _guildId: string | undefined,
      _content: string,
      _logContext?: Record<string, unknown>,
    ) => {},
  );
  const watch = vi.fn(
    async (_partyId: string): Promise<MatchResultSummary[][]> => [],
  );

  const logger = silentLogger();
  const deps: WatcherDeps & GameTrackingDeps = {
    parties,
    users: { getUserByDiscordId, getUserByPuuid },
    stats: { saveMatchStats },
    riot: testRiot(),
    announce,
    watchers: { watch },
    logger,
  };
  return {
    deps,
    parties,
    party,
    currentGames,
    getUserByDiscordId,
    getUserByPuuid,
    saveMatchStats,
    announce,
    watch,
    userRows,
    logger,
  };
}

export const jsonResponse = (
  body: unknown,
  status = 200,
  statusText = "OK",
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { "Content-Type": "application/json", ...headers },
  });

// Replaces global fetch for the current test; test/setup.ts puts the real
// one back afterwards.
export const stubFetch = (
  impl: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>,
) => {
  const mock = vi.fn(impl);
  globalThis.fetch = mock as unknown as typeof fetch;
  return mock;
};

export type RouteResponse = Response | (() => Response);

export interface RiotRoutes {
  // Responses are consumed in order; the last one repeats.
  spectator?: RouteResponse[];
  matchIds?: RouteResponse;
  timeline?: RouteResponse;
  match?: RouteResponse;
}

const resolve = (r: RouteResponse): Response =>
  typeof r === "function" ? r() : r.clone();

// A fetch stand-in that routes Riot URLs to canned responses, so a test
// reads like "spectator says X, match-v5 says Y" rather than call indices.
export function fakeRiot(routes: RiotRoutes) {
  let spectatorCalls = 0;
  return async (input: string | URL | Request): Promise<Response> => {
    const url = String(input);
    if (url.includes("/lol/spectator/v5/")) {
      const list = routes.spectator ?? [jsonResponse({}, 404, "Not Found")];
      return resolve(list[Math.min(spectatorCalls++, list.length - 1)]);
    }
    if (url.includes("/ids?") && routes.matchIds)
      return resolve(routes.matchIds);
    if (url.endsWith("/timeline") && routes.timeline)
      return resolve(routes.timeline);
    if (url.includes("/lol/match/v5/matches/") && routes.match)
      return resolve(routes.match);
    throw new Error(`Unexpected fetch in test: ${url}`);
  };
}

// What spectator-v5 returns while a scenario's match is being played.
export const activeGameFor = (scenario: Scenario): ActiveGame => ({
  gameId: Number(scenario.matchId.split("_")[1]),
  gameQueueConfigId: 450,
  participants: scenario.match.info.participants.map(({ puuid, teamId }) => ({
    puuid,
    teamId,
  })),
});

// The happy-path Riot responses for a scenario: the game is live on the
// first spectator check and over on the next; match-v5 has published it.
export const routesFor = (scenario: Scenario): RiotRoutes => ({
  spectator: [
    jsonResponse(activeGameFor(scenario)),
    jsonResponse({}, 404, "Not Found"),
  ],
  matchIds: jsonResponse([scenario.matchId]),
  timeline: jsonResponse(scenario.timeline),
  match: jsonResponse(scenario.match),
});

// Only the fields handleEnterAram / handleLeaveAram read off a Discord presence.
export const presenceWithParty = (partyId?: string): Presence =>
  ({
    activities: [
      {
        name: "League of Legends",
        details: "ARAM",
        party: partyId ? { id: partyId } : null,
      },
    ],
  }) as unknown as Presence;

export const emptyPresence = { activities: [] } as unknown as Presence;

// Only fake setTimeout and Date: faking setImmediate/nextTick/microtasks
// stalls Response.json() inside fetchJSON.
export const useFakeClock = () =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

// Moves the fake clock forward in stepMs steps until `promise` settles (a
// watcher stopping, say), then returns it. Needs useFakeClock().
export async function runUntilSettled<T>(
  promise: Promise<T>,
  { stepMs = 30_000, maxSteps = 500 } = {},
): Promise<T> {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true),
  );
  for (let i = 0; i < maxSteps && !settled; i++) {
    await vi.advanceTimersByTimeAsync(stepMs);
  }
  return promise;
}
