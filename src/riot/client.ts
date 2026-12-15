import { fetchJSON, httpErrorFrom } from "../lib/http.ts";
import type { RiotAccount, RiotMatch, RiotMatchTimeline } from "./types.ts";

const MATCHES_V5 = "/lol/match/v5/matches";
const ARAM_QUEUE = 450;

// Spectator-v5 is routed by platform (euw1) rather than region (europe),
// unlike the account/match APIs - defaults to EUW to match those.
const EUW_PLATFORM_BASE_URL = "https://euw1.api.riotgames.com";
const PLATFORM = "EUW1";

export interface RiotClientOptions {
  apiKey: string;
  // Regional routing host for account/match APIs, e.g. https://europe.api.riotgames.com
  regionalBaseUrl: string;
  platformBaseUrl?: string;
}

// Typed wrapper over the Riot endpoints the bot uses. The API key is sent
// as the X-Riot-Token header, so URLs are safe to log.
export function createRiotClient({
  apiKey,
  regionalBaseUrl,
  platformBaseUrl = EUW_PLATFORM_BASE_URL,
}: RiotClientOptions) {
  const headers = { "X-Riot-Token": apiKey };
  const get = <T>(url: string) => fetchJSON<T>(url, { headers });

  return {
    // Defaults to the EUW tagline.
    getAccountByRiotId: (gameName: string, tagLine = "EUW") =>
      get<RiotAccount>(
        `${regionalBaseUrl}/riot/account/v1/accounts/by-riot-id/${gameName}/${tagLine}`,
      ),

    // Most recent ARAM match ids, newest first. startTime is epoch seconds.
    getMatchIds: (puuid: string, count = 10, startTime?: number) =>
      get<string[]>(
        `${regionalBaseUrl}${MATCHES_V5}/by-puuid/${puuid}/ids?start=0&count=${count}&queue=${ARAM_QUEUE}${startTime ? `&startTime=${startTime}` : ""}`,
      ),

    getMatch: (matchId: string) =>
      get<RiotMatch>(`${regionalBaseUrl}${MATCHES_V5}/${matchId}`),

    // Used to determine whether a penta kill was obtained or stolen.
    getTimeline: (matchId: string) =>
      get<RiotMatchTimeline>(
        `${regionalBaseUrl}${MATCHES_V5}/${matchId}/timeline`,
      ),

    // Spectator lookup that distinguishes a 404 (game no longer live) from a
    // transient error. Throws HttpError on other failures so withRetry can
    // detect and extend the wait on a 429.
    async isInGame(puuid: string): Promise<boolean> {
      const res = await fetch(
        `${platformBaseUrl}/lol/spectator/v5/active-games/by-summoner/${puuid}`,
        { headers },
      );
      console.log("Response from spectator API");
      console.log(res);
      if (res.status === 404) return false;
      if (!res.ok) throw httpErrorFrom(res);
      return true;
    },
  };
}

export type RiotClient = ReturnType<typeof createRiotClient>;

// Match-v5 ids are the platform code the game was played on prefixed onto
// the numeric gameId the spectator API returns (e.g. "EUW1_1234567890").
export const toMatchId = (gameId: number | string): string =>
  `${PLATFORM}_${gameId}`;
