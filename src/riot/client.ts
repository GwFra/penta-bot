import { fetchJSON, HttpError, httpErrorFrom } from "../lib/http.ts";
import type { Logger } from "../lib/logger.ts";
import type {
  ActiveGame,
  RiotAccount,
  RiotMatch,
  RiotMatchTimeline,
} from "./types.ts";

const MATCHES_V5 = "/lol/match/v5/matches";
// Queue ids from https://static.developer.riotgames.com/docs/lol/queues.json.
// Both are played on Howling Abyss with gameMode "ARAM", so the queue is the
// only way to tell them apart.
export const ARAM_QUEUE = 450;
export const ARAM_MAYHEM_QUEUE = 2400;

// The queues the bot tracks, with the name used in messages.
export const ARAM_QUEUES: ReadonlyMap<number, string> = new Map([
  [ARAM_QUEUE, "ARAM"],
  [ARAM_MAYHEM_QUEUE, "ARAM: Mayhem"],
]);

export const isAramQueue = (queueId: number | undefined): boolean =>
  queueId !== undefined && ARAM_QUEUES.has(queueId);

// "ARAM" or "ARAM: Mayhem"; plain "ARAM" for an unknown or missing queue.
export const queueName = (queueId: number | undefined): string =>
  (queueId !== undefined && ARAM_QUEUES.get(queueId)) || "ARAM";

// Match-v5 ids end in the numeric gameId, which grows over time, so sorting
// on it puts the newest match first.
const gameIdOf = (matchId: string): number =>
  Number(matchId.slice(matchId.lastIndexOf("_") + 1));

// Spectator-v5 is routed by platform (euw1) rather than region (europe),
// unlike the account/match APIs - defaults to EUW to match those.
const EUW_PLATFORM_BASE_URL = "https://euw1.api.riotgames.com";
const PLATFORM = "EUW1";

// EUW on purpose: the bot is only run locally for a group of friends who
// all play on EUW, so every Riot ID is looked up with the EUW tag through
// the europe region that serves it. If it is ever used outside EUW, parse
// the tag from the player's Riot ID (Name#TAG) instead of fixing it here.
export const RIOT_TAG_LINE = "EUW";
const EUW_ACCOUNT_BASE_URL = "https://europe.api.riotgames.com";

export interface RiotClientOptions {
  apiKey: string;
  // Regional routing host for the match API, e.g. https://europe.api.riotgames.com
  // (account lookups always go to europe - see RIOT_TAG_LINE).
  regionalBaseUrl: string;
  platformBaseUrl?: string;
  logger: Logger;
}

// Typed wrapper over the Riot endpoints the bot uses. The API key is sent
// as the X-Riot-Token header, so URLs are safe to log.
export function createRiotClient({
  apiKey,
  regionalBaseUrl,
  platformBaseUrl = EUW_PLATFORM_BASE_URL,
  logger,
}: RiotClientOptions) {
  const headers = { "X-Riot-Token": apiKey };

  // Logs every request with its status and duration - not the body, as
  // timelines run to megabytes.
  const get = async <T>(url: string): Promise<T> => {
    const startedAt = Date.now();
    try {
      const body = await fetchJSON<T>(url, { headers });
      logger.debug("Riot GET {url} returned {status} in {durationMs}ms", {
        url,
        status: 200,
        durationMs: Date.now() - startedAt,
      });
      return body;
    } catch (err) {
      logger.warn("Riot GET {url} failed with {status} in {durationMs}ms", {
        url,
        status: err instanceof HttpError ? err.status : undefined,
        durationMs: Date.now() - startedAt,
        err,
      });
      throw err;
    }
  };

  return {
    // Always the EUW tag via the europe region - see RIOT_TAG_LINE.
    getAccountByRiotId: (gameName: string) =>
      get<RiotAccount>(
        `${EUW_ACCOUNT_BASE_URL}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(RIOT_TAG_LINE)}`,
      ),

    // Most recent match ids across the ARAM queues, newest first. startTime
    // is epoch seconds. Match-v5 filters on one queue per request, so this
    // asks once per queue and keeps the newest `count` of the lot. Pass
    // `queues` to ask for fewer - each queue costs one request.
    async getMatchIds(
      puuid: string,
      count = 10,
      startTime?: number,
      queues: readonly number[] = [...ARAM_QUEUES.keys()],
    ): Promise<string[]> {
      const perQueue = await Promise.all(
        queues.map((queue) =>
          get<string[]>(
            `${regionalBaseUrl}${MATCHES_V5}/by-puuid/${puuid}/ids?start=0&count=${count}&queue=${queue}${startTime ? `&startTime=${startTime}` : ""}`,
          ),
        ),
      );
      return perQueue
        .flat()
        .sort((a, b) => gameIdOf(b) - gameIdOf(a))
        .slice(0, count);
    },

    getMatch: (matchId: string) =>
      get<RiotMatch>(`${regionalBaseUrl}${MATCHES_V5}/${matchId}`),

    // Used to determine whether a penta kill was obtained or stolen.
    getTimeline: (matchId: string) =>
      get<RiotMatchTimeline>(
        `${regionalBaseUrl}${MATCHES_V5}/${matchId}/timeline`,
      ),

    // The game the player is in right now, or null if they aren't in one
    // (spectator answers 404). Throws HttpError on other failures so
    // withRetry can detect and extend the wait on a 429.
    async getActiveGame(puuid: string): Promise<ActiveGame | null> {
      const url = `${platformBaseUrl}/lol/spectator/v5/active-games/by-summoner/${puuid}`;
      const startedAt = Date.now();
      const res = await fetch(url, { headers });
      logger.debug("Riot GET {url} returned {status} in {durationMs}ms", {
        url,
        status: res.status,
        durationMs: Date.now() - startedAt,
      });
      if (res.status === 404) return null;
      if (!res.ok) throw httpErrorFrom(res);
      return (await res.json()) as ActiveGame;
    },
  };
}

export type RiotClient = ReturnType<typeof createRiotClient>;

// Match-v5 ids are the platform code the game was played on prefixed onto
// the numeric gameId the spectator API returns (e.g. "EUW1_1234567890").
export const toMatchId = (gameId: number | string): string =>
  `${PLATFORM}_${gameId}`;
