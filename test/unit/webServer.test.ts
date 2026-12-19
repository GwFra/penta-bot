import request from "supertest";
import { createApp, type HealthStatus } from "../../src/web/server.ts";
import { jsonResponse, silentLogger, stubFetch } from "../helpers.ts";

const TOKEN_URL = "https://discord.com/api/oauth2/token";

const HEALTHY: HealthStatus = { discord: "ready", redis: "ok" };

// The app with a registerUser that saves the user (with `lolName` as the
// League account they've already linked, if any), and a fetch stub
// answering Discord's token and user endpoints - anything else, such as
// the connections endpoint, fails the test.
function testApp(
  health: HealthStatus = HEALTHY,
  lolName: string | null = "alice#EUW",
) {
  const fetchMock = stubFetch(async (input) => {
    const url = String(input);
    if (url === TOKEN_URL)
      return jsonResponse({ access_token: "token", token_type: "Bearer" });
    if (url.endsWith("/users/@me"))
      return jsonResponse({ id: "1", username: "alice", discriminator: "0" });
    throw new Error(`Unexpected fetch in test: ${url}`);
  });
  const registerUser = vi.fn(async () => ({
    id: 1,
    discordId: "1",
    discordName: "alice",
    lolName,
    puuid: lolName ? "puuid-alice" : null,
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
    registerUser,
    logger: silentLogger(),
  });
  const tokenRequests = () =>
    fetchMock.mock.calls.filter(([u]) => String(u) === TOKEN_URL);
  return { app, registerUser, tokenRequests };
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
    const { app, registerUser, tokenRequests } = testApp();
    const { state, cookie } = await startFlow(app);

    const res = await request(app)
      .get(`/auth/discord/callback?code=abc&state=${state}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Signed in");
    expect(res.text).toContain("League account: alice#EUW");
    expect(tokenRequests()).toHaveLength(1);
    expect(String(tokenRequests()[0][1]?.body)).toContain("code=abc");
    expect(registerUser).toHaveBeenCalledOnce();
    expect((res.headers["set-cookie"] as unknown as string[])[0]).toMatch(
      /^oauth_state=;.*Expires=Thu, 01 Jan 1970/,
    );
  });
});

describe("Discord sign-in", () => {
  it("asks Discord for the identify scope only", async () => {
    const { res } = await startFlow(testApp().app);
    expect(new URL(res.headers.location).searchParams.get("scope")).toBe(
      "identify",
    );
  });

  it("tells a member with no League account to run !link", async () => {
    const { app } = testApp(HEALTHY, null);
    const { state, cookie } = await startFlow(app);

    const res = await request(app)
      .get(`/auth/discord/callback?code=abc&state=${state}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Signed in");
    expect(res.text).toContain("<code>!link your game name</code>");
  });
});

describe("Discord OAuth state - rejection reasons in the log", () => {
  // The app with a spy on logger.warn.
  function appWithWarn() {
    const logger = silentLogger();
    const warn = vi.spyOn(logger, "warn");
    const app = createApp({
      oauth: {
        clientId: "id",
        clientSecret: "secret",
        redirectUri: "http://localhost:3000/auth/discord/callback",
      },
      sessionSecret: "test-secret",
      health: async () => HEALTHY,
      registerUser: vi.fn(),
      logger,
    });
    const reason = () =>
      ((warn.mock.calls[0] as unknown[])[1] as { reason: string }).reason;
    return { app, reason };
  }

  it.each([
    [
      "no state",
      "/auth/discord/callback?code=abc",
      undefined,
      /no state from Discord/,
    ],
    [
      "no cookie",
      "/auth/discord/callback?code=abc&state=x",
      undefined,
      /no state cookie/,
    ],
    [
      "unsigned cookie",
      "/auth/discord/callback?code=abc&state=x",
      "oauth_state=x",
      /isn't signed/,
    ],
    [
      "bad signature",
      "/auth/discord/callback?code=abc&state=x",
      "oauth_state=s%3Ax.bad",
      /bad signature/,
    ],
  ])("logs %s", async (_name, url, cookie, expected) => {
    const { app, reason } = appWithWarn();
    const req = request(app).get(url);
    if (cookie) req.set("Cookie", cookie);
    expect((await req).status).toBe(400);
    expect(reason()).toMatch(expected);
  });

  it("logs a state that doesn't match the cookie", async () => {
    const { app, reason } = appWithWarn();
    const { cookie } = await startFlow(app);
    await request(app)
      .get("/auth/discord/callback?code=abc&state=wrong")
      .set("Cookie", cookie);
    expect(reason()).toMatch(/doesn't match/);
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
