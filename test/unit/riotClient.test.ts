import { toMatchId } from "../../src/riot/client.ts";
import { HttpError } from "../../src/lib/http.ts";
import { TEST_API_KEY, jsonResponse, stubFetch, testRiot } from "../helpers.ts";

const EUROPE = "https://europe.api.riotgames.com";

// Calls `fn` against a stubbed fetch and returns the URL and headers sent.
async function requestFor(
  fn: (riot: ReturnType<typeof testRiot>) => Promise<unknown>,
  response: () => Response = () => jsonResponse({}),
) {
  const fetchMock = stubFetch(async () => response());
  await fn(testRiot());
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), headers: init?.headers as Record<string, string> };
}

describe("Riot client", () => {
  it("sends the API key as X-Riot-Token, never in the URL", async () => {
    const { url, headers } = await requestFor((riot) =>
      riot.getMatch("EUW1_1"),
    );
    expect(headers).toEqual({ "X-Riot-Token": TEST_API_KEY });
    expect(url).not.toContain("api_key");
  });

  it("getAccountByRiotId looks up a Riot ID on the EUW tagline", async () => {
    const { url } = await requestFor((riot) =>
      riot.getAccountByRiotId("elementninjara"),
    );
    expect(url).toBe(
      `${EUROPE}/riot/account/v1/accounts/by-riot-id/elementninjara/EUW`,
    );
  });

  it("getMatchIds defaults to the last 10 ARAMs", async () => {
    const { url } = await requestFor((riot) => riot.getMatchIds("puuid-alice"));
    expect(url).toBe(
      `${EUROPE}/lol/match/v5/matches/by-puuid/puuid-alice/ids?start=0&count=10&queue=450`,
    );
  });

  it("getMatchIds adds startTime when given", async () => {
    const { url } = await requestFor((riot) =>
      riot.getMatchIds("puuid-alice", 1, 1790964000),
    );
    expect(url).toMatch(/&count=1&queue=450&startTime=1790964000$/);
  });

  it("getMatch and getTimeline hit match-v5", async () => {
    expect((await requestFor((riot) => riot.getMatch("EUW1_7"))).url).toBe(
      `${EUROPE}/lol/match/v5/matches/EUW1_7`,
    );
    expect((await requestFor((riot) => riot.getTimeline("EUW1_7"))).url).toBe(
      `${EUROPE}/lol/match/v5/matches/EUW1_7/timeline`,
    );
  });

  it("rejects with HttpError when a lookup fails", async () => {
    stubFetch(async () => jsonResponse({}, 404, "Not Found"));
    await expect(testRiot().getMatch("EUW1_7")).rejects.toMatchObject({
      name: "HttpError",
      status: 404,
    });
  });

  it("HttpError exposes Retry-After in ms", async () => {
    stubFetch(async () =>
      jsonResponse({}, 429, "Too Many Requests", { "Retry-After": "7" }),
    );
    const err = await testRiot()
      .getMatch("EUW1_7")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 429, retryAfterMs: 7000 });
  });

  describe("isInGame", () => {
    it("uses the EUW platform host", async () => {
      const { url, headers } = await requestFor((riot) =>
        riot.isInGame("puuid-alice"),
      );
      expect(url).toBe(
        "https://euw1.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/puuid-alice",
      );
      expect(headers).toEqual({ "X-Riot-Token": TEST_API_KEY });
    });

    it.each([
      [200, true],
      [404, false],
    ])("returns %s -> %s", async (status, expected) => {
      stubFetch(async () => jsonResponse({}, status));
      await expect(testRiot().isInGame("puuid-alice")).resolves.toBe(expected);
    });

    it("throws HttpError on other failures", async () => {
      stubFetch(async () =>
        jsonResponse({}, 429, "Too Many Requests", { "Retry-After": "3" }),
      );
      await expect(testRiot().isInGame("puuid-alice")).rejects.toMatchObject({
        status: 429,
        retryAfterMs: 3000,
      });
    });
  });

  it("toMatchId prefixes the spectator gameId with the platform", () => {
    expect(toMatchId(7000000004)).toBe("EUW1_7000000004");
    expect(toMatchId("7000000004")).toBe("EUW1_7000000004");
  });
});
