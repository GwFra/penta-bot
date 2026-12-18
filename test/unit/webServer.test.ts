import request from "supertest";
import { createApp, type HealthStatus } from "../../src/web/server.ts";
import { jsonResponse, silentLogger, stubFetch } from "../helpers.ts";

const TOKEN_URL = "https://discord.com/api/oauth2/token";

const HEALTHY: HealthStatus = { discord: "ready", redis: "ok" };

// The app with a linkAccount that always finds a League connection, and a
// fetch stub answering Discord's token, user and connections endpoints.
function testApp(health: HealthStatus = HEALTHY) {
  const fetchMock = stubFetch(async (input) => {
    const url = String(input);
    if (url === TOKEN_URL)
      return jsonResponse({ access_token: "token", token_type: "Bearer" });
    if (url.endsWith("/users/@me"))
      return jsonResponse({ id: "1", username: "alice", discriminator: "0" });
    if (url.endsWith("/users/@me/connections")) return jsonResponse([]);
    throw new Error(`Unexpected fetch in test: ${url}`);
  });
  const linkAccount = vi.fn(async () => ({
    id: 1,
    discordId: "1",
    discordName: "alice",
    lolName: "alice#EUW",
    puuid: "puuid-alice",
    createdAt: null,
  }));
  const app = createApp({
    oauth: {
      clientId: "client-id",
      clientSecret: "client-secret",
      redirectUri: "https://example.com/auth/discord/callback",
    },
    sessionSecret: "test-secret",
    health: async () => health,
    linkAccount,
    logger: silentLogger(),
  });
  const tokenRequests = () =>
    fetchMock.mock.calls.filter(([u]) => String(u) === TOKEN_URL);
  return { app, linkAccount, tokenRequests };
}

// Starts the flow; returns the state sent to Discord and the cookie set.
async function startFlow(app: ReturnType<typeof testApp>["app"]) {
  const res = await request(app).get("/auth/discord");
  const state = new URL(res.headers.location).searchParams.get("state")!;
  const [cookie] = res.headers["set-cookie"] as unknown as string[];
  return { res, state, cookie: cookie.split(";")[0] };
}

describe("Discord OAuth state", () => {
  it("sends a random state to Discord and keeps it in a signed cookie", async () => {
    const { app } = testApp();
    const first = await startFlow(app);
    const second = await startFlow(app);

    expect(first.res.status).toBe(302);
    expect(first.state).toMatch(/^[0-9a-f]{32}$/);
    expect(first.state).not.toBe(second.state);
    const setCookie = (
      first.res.headers["set-cookie"] as unknown as string[]
    )[0];
    expect(setCookie).toMatch(/^oauth_state=s%3A/); // signed
    expect(setCookie).toMatch(/Max-Age=600/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
  });

  it("rejects a callback with no state", async () => {
    const { app, tokenRequests } = testApp();
    const { cookie } = await startFlow(app);

    const res = await request(app)
      .get("/auth/discord/callback?code=abc")
      .set("Cookie", cookie);

    expect(res.status).toBe(400);
    expect(res.text).toContain("Something went wrong");
    expect(tokenRequests()).toHaveLength(0);
  });

  it("rejects a callback whose state doesn't match the cookie", async () => {
    const { app, tokenRequests } = testApp();
    const { cookie } = await startFlow(app);

    const res = await request(app)
      .get(`/auth/discord/callback?code=abc&state=${"0".repeat(32)}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(400);
    expect(tokenRequests()).toHaveLength(0);
  });

  it("rejects a callback with the state but no cookie", async () => {
    const { app, tokenRequests } = testApp();
    const { state } = await startFlow(app);

    const res = await request(app).get(
      `/auth/discord/callback?code=abc&state=${state}`,
    );

    expect(res.status).toBe(400);
    expect(tokenRequests()).toHaveLength(0);
  });

  it("rejects a forged (unsigned) cookie", async () => {
    const { app, tokenRequests } = testApp();
    const state = "a".repeat(32);

    const res = await request(app)
      .get(`/auth/discord/callback?code=abc&state=${state}`)
      .set("Cookie", `oauth_state=${state}`);

    expect(res.status).toBe(400);
    expect(tokenRequests()).toHaveLength(0);
  });

  it("exchanges the code and clears the cookie when the state matches", async () => {
    const { app, linkAccount, tokenRequests } = testApp();
    const { state, cookie } = await startFlow(app);

    const res = await request(app)
      .get(`/auth/discord/callback?code=abc&state=${state}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Account linked");
    expect(tokenRequests()).toHaveLength(1);
    expect(String(tokenRequests()[0][1]?.body)).toContain("code=abc");
    expect(linkAccount).toHaveBeenCalledOnce();
    expect((res.headers["set-cookie"] as unknown as string[])[0]).toMatch(
      /^oauth_state=;.*Expires=Thu, 01 Jan 1970/,
    );
  });
});

describe("GET /healthz", () => {
  it("is 200 when Discord is ready and Redis answers", async () => {
    const res = await request(testApp().app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ discord: "ready", redis: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it.each<HealthStatus>([
    { discord: "not ready", redis: "ok" },
    { discord: "ready", redis: "down" },
    { discord: "not ready", redis: "down" },
  ])("is 503 for %o", async (status) => {
    const res = await request(testApp(status).app).get("/healthz");
    expect(res.status).toBe(503);
    expect(res.body).toEqual(status);
  });
});
