import {
  createRiotClient,
  isAramQueue,
  queueName,
  toMatchId,
} from "../../src/riot/client.ts";
import { HttpError } from "../../src/lib/http.ts";
import {
  TEST_API_KEY,
  jsonResponse,
  silentLogger,
  stubFetch,
  testRiot,
} from "../helpers.ts";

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

  describe("getAccountByRiotId", () => {
    const ACCOUNTS = `${EUROPE}/riot/account/v1/accounts/by-riot-id`;

    it("looks up a Riot ID on the EUW tagline", async () => {
      const { url } = await requestFor((riot) =>
        riot.getAccountByRiotId("elementninjara"),
      );
      expect(url).toBe(`${ACCOUNTS}/elementninjara/EUW`);
    });

    it("encodes spaces in the name", async () => {
      const { url } = await requestFor((riot) =>
        riot.getAccountByRiotId("Some Name"),
      );
      expect(url).toBe(`${ACCOUNTS}/Some%20Name/EUW`);
    });

    it("encodes non-ASCII characters in the name", async () => {
      const { url } = await requestFor((riot) =>
        riot.getAccountByRiotId("Héloïse"),
      );
      expect(url).toBe(`${ACCOUNTS}/H%C3%A9lo%C3%AFse/EUW`);
    });

    it("keeps a # in the name inside the name, still on the EUW tag", async () => {
      const { url } = await requestFor((riot) =>
        riot.getAccountByRiotId("Name#NA1"),
      );
      expect(url).toBe(`${ACCOUNTS}/Name%23NA1/EUW`);
    });

    it("always asks europe, whatever region the client is set up for", async () => {
      const fetchMock = stubFetch(async () => jsonResponse({}));
      await createRiotClient({
        apiKey: TEST_API_KEY,
        regionalBaseUrl: "https://americas.api.riotgames.com",
        logger: silentLogger(),
      }).getAccountByRiotId("elementninjara");
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        `${ACCOUNTS}/elementninjara/EUW`,
      );
    });
  });

  describe("getMatchIds", () => {
    // Answers each queue's request with its own ids.
    const byQueue = (ids: Record<string, string[]>) =>
      stubFetch(async (input) =>
        jsonResponse(ids[new URL(String(input)).searchParams.get("queue")!]),
      );

    it("asks for the last 10 of each ARAM queue", async () => {
      const fetchMock = byQueue({ 450: [], 2400: [] });
      await testRiot().getMatchIds("puuid-alice");
      expect(fetchMock.mock.calls.map(([u]) => String(u)).sort()).toEqual([
        `${EUROPE}/lol/match/v5/matches/by-puuid/puuid-alice/ids?start=0&count=10&queue=2400`,
        `${EUROPE}/lol/match/v5/matches/by-puuid/puuid-alice/ids?start=0&count=10&queue=450`,
      ]);
    });

    it("adds startTime when given", async () => {
      const fetchMock = byQueue({ 450: [], 2400: [] });
      await testRiot().getMatchIds("puuid-alice", 1, 1790964000);
      for (const [url] of fetchMock.mock.calls) {
        expect(String(url)).toMatch(
          /&count=1&queue=(450|2400)&startTime=1790964000$/,
        );
      }
    });

    it("merges the queues newest first and keeps `count` of them", async () => {
      byQueue({
        450: ["EUW1_7000000009", "EUW1_7000000003"],
        2400: ["EUW1_7000000012", "EUW1_7000000005"],
      });
      await expect(testRiot().getMatchIds("puuid-alice", 3)).resolves.toEqual([
        "EUW1_7000000012",
        "EUW1_7000000009",
        "EUW1_7000000005",
      ]);
    });
  });

  it.each([
    [450, true, "ARAM"],
    [2400, true, "ARAM: Mayhem"],
    [420, false, "ARAM"],
    [undefined, false, "ARAM"],
  ])("queue %s: isAramQueue %s, named %s", (queue, isAram, name) => {
    expect(isAramQueue(queue)).toBe(isAram);
    expect(queueName(queue)).toBe(name);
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

  describe("getActiveGame", () => {
    it("uses the EUW platform host", async () => {
      const { url, headers } = await requestFor((riot) =>
        riot.getActiveGame("puuid-alice"),
      );
      expect(url).toBe(
        "https://euw1.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/puuid-alice",
      );
      expect(headers).toEqual({ "X-Riot-Token": TEST_API_KEY });
    });

    it.each([
      [200, { gameId: 7000000004 }],
      [404, null],
    ])("returns %s -> %j", async (status, expected) => {
      stubFetch(async () => jsonResponse({ gameId: 7000000004 }, status));
      await expect(testRiot().getActiveGame("puuid-alice")).resolves.toEqual(
        expected,
      );
    });

    it("throws HttpError on other failures", async () => {
      stubFetch(async () =>
        jsonResponse({}, 429, "Too Many Requests", { "Retry-After": "3" }),
      );
      await expect(
        testRiot().getActiveGame("puuid-alice"),
      ).rejects.toMatchObject({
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
