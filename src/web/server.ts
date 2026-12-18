import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import cookieParser from "cookie-parser";
import { PermissionFlagsBits } from "discord.js";
import express from "express";
import { successPage, errorPage } from "./pages.ts";
import type {
  DiscordConnection,
  DiscordIdentity,
} from "../features/accounts/accountLink.ts";
import type { User } from "../infra/db/schema.ts";
import type { Logger } from "../lib/logger.ts";

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface WebServerOptions {
  port: string | number;
  oauth: OAuthConfig;
  // Signs the OAuth state cookie.
  sessionSecret: string;
  // Reports on the bot's connections for GET /healthz; built in index.ts so
  // web/ doesn't need the Discord or Redis clients. Shouldn't throw.
  health: () => Promise<HealthStatus>;
  // Links the Discord user's League connection to a tracked user; resolves
  // null when they have no League account connected.
  linkAccount: (
    user: DiscordIdentity,
    connections: DiscordConnection[],
  ) => Promise<User | null>;
  logger: Logger;
}

export interface HealthStatus {
  discord: "ready" | "not ready";
  redis: "ok" | "down";
}

const isHealthy = ({ discord, redis }: HealthStatus) =>
  discord === "ready" && redis === "ok";

interface DiscordTokenResponse {
  access_token: string;
  token_type: string;
}

interface DiscordUser {
  id: string;
  username: string;
  discriminator: string;
  global_name?: string | null;
  avatar?: string | null;
}

// What the bot asks for when it's added to a server: enough to read
// commands and reply to them.
const BOT_PERMISSIONS =
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.ReadMessageHistory;

// The "Add to Discord" link on the website.
export function inviteUrl(clientId: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    scope: "bot",
    permissions: BOT_PERMISSIONS.toString(),
  });
  return `https://discord.com/oauth2/authorize?${params}`;
}

// The OAuth state cookie: set when the flow starts, checked and cleared
// when Discord sends the user back. Signed, so it can't be forged, and
// scoped to the auth routes.
const STATE_COOKIE = "oauth_state";
const STATE_TTL_MS = 10 * 60 * 1000;

function createAuthRouter({
  oauth: { clientId, clientSecret, redirectUri },
  linkAccount,
  logger,
}: Omit<WebServerOptions, "port" | "sessionSecret" | "health">) {
  const router = express.Router();
  const cookieOptions = {
    httpOnly: true,
    // Served over https in production; plain http in local dev.
    secure: redirectUri.startsWith("https://"),
    sameSite: "lax",
    path: "/auth/discord",
  } as const;

  // Step 1: send the user here to start the OAuth2 flow. The random state
  // goes to Discord and into a cookie; the callback only accepts a code
  // that comes back with the same state, so nobody can make someone else's
  // browser finish a flow they started (login CSRF).
  router.get("/auth/discord", (req, res) => {
    const state = randomBytes(16).toString("hex");
    res.cookie(STATE_COOKIE, state, {
      ...cookieOptions,
      signed: true,
      maxAge: STATE_TTL_MS,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "identify connections",
      state,
    });
    res.redirect(`https://discord.com/api/oauth2/authorize?${params}`);
  });

  // Step 2: Discord redirects back here with a one-time code
  router.get("/auth/discord/callback", async (req, res) => {
    // Missing, expired or tampered cookies all read as not a string.
    const expectedState: unknown = req.signedCookies[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, cookieOptions);
    if (
      typeof expectedState !== "string" ||
      req.query.state !== expectedState
    ) {
      logger.warn("Discord OAuth callback with a missing or wrong state");
      return void res
        .status(400)
        .send(errorPage("This link has expired. Please start again."));
    }

    const code = req.query.code;
    if (!code || typeof code !== "string") {
      return void res.status(400).send(errorPage("Missing authorization code"));
    }

    try {
      const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
        }),
      });

      if (!tokenRes.ok) {
        throw new Error(`Token exchange failed: ${tokenRes.status}`);
      }

      const { access_token, token_type } =
        (await tokenRes.json()) as DiscordTokenResponse;

      // Use the access token to fetch the user's identity - not too sure what we want from this
      const userRes = await fetch("https://discord.com/api/users/@me", {
        headers: {
          Authorization: `${token_type} ${access_token}`,
        },
      });
      const user = (await userRes.json()) as DiscordUser;

      // The connections scope lets us read the user's linked accounts - this
      // is the only context where Discord exposes them (bot tokens can't).
      const connectionsRes = await fetch(
        "https://discord.com/api/users/@me/connections",
        {
          headers: {
            Authorization: `${token_type} ${access_token}`,
          },
        },
      );
      const connections = (await connectionsRes.json()) as DiscordConnection[];

      const linkedUser = await linkAccount(user, connections);
      // Only the user's id and name are logged - never the OAuth tokens.
      const log = logger.child({ discordId: user.id, username: user.username });
      if (!linkedUser) {
        log.info("{username} has no League of Legends connection to link");
        return void res.send(
          errorPage(
            "No League of Legends connection found on your Discord account. Add one under Settings → Connections and try again.",
          ),
        );
      }

      log.info("Linked {username} to League account {lolName}", {
        lolName: linkedUser.lolName,
        puuid: linkedUser.puuid,
      });
      res.send(successPage(user));
    } catch (err) {
      logger.error("Discord account-link callback failed", { err });
      res.status(500).send(errorPage("Authentication failed"));
    }
  });

  return router;
}

// The Express app without listening, so tests can drive it.
export function createApp({
  sessionSecret,
  health,
  ...options
}: Omit<WebServerOptions, "port">) {
  const app = express();
  // For the host's health check: 200 when connected to Discord and Redis,
  // 503 otherwise.
  app.get("/healthz", async (_req, res) => {
    const status = await health();
    res
      .status(isHealthy(status) ? 200 : 503)
      .set("Cache-Control", "no-store")
      .json(status);
  });
  app.use(cookieParser(sessionSecret));
  app.use(createAuthRouter(options));
  app.get("/invite", (req, res) =>
    res.redirect(inviteUrl(options.oauth.clientId)),
  );
  // Paths below are relative to the working directory - run the bot from
  // the repo root.
  app.use("/assets", express.static("src/web/assets"));
  // The website, built by `npm run build:web`. `extensions` serves
  // privacy.html at /privacy.
  app.use(express.static("web/dist", { extensions: ["html"] }));
  return app;
}

// Returns the listening server, so shutdown can close it.
export function startWebServer({ port, ...options }: WebServerOptions): Server {
  return createApp(options).listen(port, () =>
    options.logger.info("Auth server listening on port {port}", { port }),
  );
}
