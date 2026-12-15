import type { Presence } from "discord.js";
import winston from "winston";
import { createRiotClient } from "../src/riot/client.ts";
import type { GameTrackingDeps } from "../src/features/games/tracking.ts";
import type { PartyHash } from "../src/features/games/partyStore.ts";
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

// Dependencies for features/games/tracking.ts: an in-memory party store
// seeded with `party`, a users repo that knows `trackedUsers`
// (discordId -> puuid), and the real Riot client over the stubbed fetch.
export function trackingDeps(
  party: PartyHash = {},
  trackedUsers: Record<string, string> = {},
) {
  const getParty = vi.fn(async (_partyId: string) => party);
  const addPlayer = vi.fn(
    async (_partyId: string, _discordId: string, _puuid: string) => {},
  );
  const getUserByDiscordId = vi.fn(async (discordId: string) =>
    discordId in trackedUsers
      ? ({ puuid: trackedUsers[discordId] } as Awaited<
          ReturnType<GameTrackingDeps["users"]["getUserByDiscordId"]>
        >)
      : null,
  );
  const logger = silentLogger();
  const deps: GameTrackingDeps = {
    parties: { getParty, addPlayer },
    users: { getUserByDiscordId },
    riot: testRiot(),
    logger,
  };
  return { deps, getParty, addPlayer, getUserByDiscordId, logger };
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

// The happy-path Riot responses for a scenario: game over, one match id.
export const routesFor = (scenario: Scenario): RiotRoutes => ({
  spectator: [jsonResponse({}, 404, "Not Found")],
  matchIds: jsonResponse([scenario.matchId]),
  timeline: jsonResponse(scenario.timeline),
  match: jsonResponse(scenario.match),
});

// Only the fields handleGameEnd reads off a Discord presence.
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
