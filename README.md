# Penta Bot

A Discord bot (built on discord.js) that watches members' League of Legends
(ARAM) presence, tracks who's playing together, and analyses finished games
via the Riot API for pentakills, **stolen** pentakills and Poro King snowball
stats. Data is persisted to Postgres (Neon) via Drizzle ORM; live party
membership is kept in Redis.

## Project structure

TypeScript throughout, running as native ESM. The bot lives in `src/`; the
public website (landing, privacy and terms pages) lives in `web/`.
`npm run build` compiles `src/` to `dist/` and builds the website into
`web/dist/`.

```
src/
├── index.ts                    -> startup only: load config, create clients, wire everything, log in
├── config.ts                   -> the only place env vars are read (loadConfig, requireEnv)
├── bot/                        -> everything Discord-specific
│   ├── client.ts               -> discord.js Client + gateway intents
│   ├── types.ts                -> Command and BotContext (the deps every handler gets)
│   ├── announce.ts             -> posts game results in a server's results channel
│   ├── commands/
│   │   ├── index.ts            -> command registry - add new commands here
│   │   ├── ping.ts             -> !ping
│   │   ├── link.ts             -> !link (links a League account)
│   │   ├── history.ts          -> !history
│   │   ├── leaderboard.ts      -> !leaderboard
│   │   └── setup.ts            -> !setup (results channel)
│   └── events/
│       ├── index.ts            -> registers all handlers on the client
│       ├── ready.ts            -> logs the bot's tag once connected, resumes game watchers
│       ├── messageCreate.ts    -> dispatches !-prefixed messages to commands
│       └── presenceUpdate.ts   -> detects ARAM presence, hands off to features/games
├── features/                   -> the bot's actual behaviour, grouped by feature
│   ├── games/
│   │   ├── tracking.ts         -> handleEnterAram / handleLeaveAram: presence -> party membership
│   │   ├── watcher.ts          -> one spectator-API watcher per party: finds each game and when it ends
│   │   ├── matchResults.ts     -> processMatch: wait for match-v5, analyse, save, post
│   │   └── partyStore.ts       -> Redis: party hashes, current games, watched parties, match claims
│   ├── pentas/
│   │   ├── analysis.ts         -> pure: (match, timeline, tracked) -> per-player stats, steals, snowballs
│   │   ├── resultsMessage.ts   -> pure: analysis results -> the Discord results message
│   │   └── statsRepo.ts        -> matches / match_stats / stolen_pentas reads and writes
│   ├── accounts/
│   │   ├── accountLink.ts      -> typed game name -> Riot PUUID -> users row; website sign-in
│   │   └── userRepo.ts         -> users table reads and writes
│   └── guilds/
│       └── guildSettingsRepo.ts -> guild_settings reads and writes (results channel)
├── riot/
│   ├── client.ts               -> typed Riot API client (account, match-v5, spectator-v5)
│   └── types.ts                -> the parts of Riot's responses the bot reads
├── infra/
│   ├── db/
│   │   ├── index.ts            -> createDb() - Drizzle over Neon
│   │   └── schema.ts           -> users, matches, match_stats, stolen_pentas, guild_settings
│   └── redis.ts                -> createRedis()
├── web/                        -> Express server: website, /invite and the Discord OAuth2 account-link flow
│   ├── server.ts
│   ├── pages.ts                -> account-link success / error HTML pages
│   └── assets/
└── lib/                        -> small, app-agnostic helpers
    ├── http.ts                 -> fetchJSON + HttpError
    ├── logger.ts               -> createLogger (console, JSON file, Seq) - see Logging
    ├── retry.ts                -> withRetry (exponential backoff, honours Retry-After)
    └── table.ts                -> renders aligned text tables for Discord

test/
├── setup.ts                    -> restores fetch/timers after each test
├── helpers.ts                  -> fake Riot routing, tracking deps, presence builders
├── unit/                       -> analysis, Riot client, party store
├── integration/                -> handleGameStart/End end to end; Riot-format timeline fixtures
└── fixtures/                   -> synthetic scenarios + Riot-format timelines (see Testing)

web/                            -> the public website: React + Tailwind + shadcn/ui, built with Vite
├── index.html, privacy.html, terms.html  -> one HTML entry per page (no client-side router)
├── vite.config.ts              -> builds into web/dist, which src/web/server.ts serves
├── components.json             -> shadcn config (components go in src/components/ui)
└── src/
    ├── entries/                -> one tiny entry per page that mounts its component
    ├── pages/                  -> Landing, Privacy, Terms
    ├── components/             -> site components (header, footer, divider...)
    │   └── ui/                 -> shadcn components (button, card, badge, table)
    ├── lib/site.ts             -> shared links, contact details, Riot legal notice
    └── index.css               -> Tailwind + theme colours

scripts/                        -> one-off dev scripts (Riot/Redis examples)
drizzle/                        -> generated SQL migrations (`npm run db:generate`) - don't edit by hand
drizzle.config.ts               -> drizzle-kit config for `db:generate` / `db:push`
tsconfig.json                   -> type-checks everything (src, test, scripts)
tsconfig.build.json             -> compiles src/ only into dist/
vitest.config.ts                -> test runner config (setup file, coverage)
docker-compose.yml              -> Seq, the local log viewer (see Logging)
Dockerfile                      -> production image: bot + website in one process (see Docker)
```

### How the layers depend on each other

```
index.ts ──▶ bot/ ──▶ features/ ──▶ riot/, infra/, lib/
   │                                    ▲
   └──── creates every client ──────────┘ and passes them down
```

- **`index.ts` is the only place connections are created.** It builds the
  Riot client, Drizzle DB, Redis client and repos once, bundles them into a
  `BotContext`, and passes that to event handlers and commands. Nothing opens
  a connection just because it was imported, so tests can pass in fakes
  without mocking modules.
- **`config.ts` is the only place environment variables are read** (scripts
  aside), and `loadConfig()` runs first so a missing variable fails at
  startup.
- **`features/` doesn't know about the Discord client.** It may take a
  discord.js `Presence` as input, but sending messages, registering handlers
  and intents all live in `bot/`.
- **Analysis is pure.** `features/pentas/analysis.ts` takes data in and
  returns results; fetching and saving happen in the caller.
- **`lib/` imports nothing from the app.**

### Where new code goes

| Adding...                                 | Put it in                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A chat command                            | `src/bot/commands/<name>.ts` (default-export a `Command`), then list it in `src/bot/commands/index.ts` |
| A Discord event handler                   | `src/bot/events/<event>.ts`, registered from `src/bot/events/index.ts`                                 |
| A Riot endpoint                           | a method on `createRiotClient` in `src/riot/client.ts` (+ types in `types.ts`)                         |
| A table or column                         | `src/infra/db/schema.ts`, then `npm run db:generate` and commit the new file in `drizzle/`             |
| Queries for a feature                     | a `*Repo.ts` in that feature's folder, created from `db` in `index.ts`                                 |
| A shared dependency for handlers/commands | `BotContext` in `src/bot/types.ts`, built in `src/index.ts`                                            |
| An environment variable                   | `Config` / `loadConfig()` in `src/config.ts` and `.env.sample`                                         |

## How it works

### Startup (`src/index.ts`)

1. `loadConfig()` reads and validates the environment, and `createLogger()`
   sets up logging.
2. Creates the Discord client, then the Riot client, database, Redis client,
   repos, party store, results announcer and game watchers, and bundles them
   into a `BotContext`.
3. Registers the `ready`, `messageCreate` and `presenceUpdate` handlers.
   Once ready, it resumes watching any parties that were mid-session when
   the bot last stopped.
4. Starts the OAuth web server on `PORT` (default `3000`) and logs in.
5. On `SIGTERM` (hosts send it on every deploy) or `SIGINT` (Ctrl+C), shuts
   down cleanly (`lib/shutdown.ts`): closes the web server, stops the game
   watchers at their next check, disconnects from Discord, closes Redis and
   exits 0. Watchers stay listed in Redis with their current game, so they
   resume on the next start. If shutdown takes over 10 seconds it exits 1.

### Automatic game tracking (`src/features/games/`)

Players don't run a command to be tracked. Discord Rich Presence says who
is playing ARAM and with which Discord party; Riot's spectator API decides
when each game starts and ends. Presence alone can't: it drops out
mid-game, and may not change at all between back-to-back games.

`bot/events/presenceUpdate.ts` treats a presence as "in ARAM" when it has a
`League of Legends` activity whose `details` starts with `ARAM` (so ARAM:
Mayhem counts too).

1. **Any ARAM presence update - `handleEnterAram`:** looks the member up by
   Discord ID. If they've linked a League account (have a `puuid`), they're
   added to their Discord party's Redis hash (`partyStore.addPlayer`) along
   with the server it came from, and the party's watcher is started if it
   isn't running. The party id comes from the League activity, but Discord
   only shows it in the lobby, not from champ select on. So each player's
   party is remembered (`player:<discordId>`, for 3 hours after their last
   ARAM update): a presence without a party id keeps them in it, and one
   with a different party id moves them. A player who has never shown a
   party id (queueing alone, say) gets a party of their own,
   `solo-<discordId>`.
2. **Leaving ARAM - `handleLeaveAram`:** removes them from their remembered
   party. A game already in progress is still tracked to the end. The
   party stays remembered, because Discord drops the ARAM status after every
   game and shows it again, without a party id, a few seconds later.
3. **The party's watcher (`watcher.ts`)** makes one spectator-v5 call every
   30s (`riot.getActiveGame`, through `withRetry`, which backs off on errors
   and honours `Retry-After` on 429s):
   - With no game in progress, it asks about one party member, taking turns.
     If they're in an ARAM (queue 450) or ARAM: Mayhem (queue 2400), the
     spectator's `gameId` gives the
     exact match id. It claims the match (`partyStore.claimMatch`, a
     `match:<id>` key set with `NX`, so a game seen by two parties is only
     handled once) and records it as the party's current game, with the
     party members who are in it.
   - With a game in progress, it asks about one of that game's players.
     Once that 404s, the game is over and it runs `processMatch`
     (`matchResults.ts`):
     - polls match-v5 every 30s until the match is published, giving up
       after 10 minutes. Each match and timeline request retries 429s and
       5xx errors for up to 2 minutes, honouring `Retry-After`; other errors
       aren't retried;
     - for ARAM: Mayhem, match-v5 answers 403: Riot doesn't publish those
       matches to API keys like ours. It posts a basic message instead
       (`formatBasicResults`: who played and for roughly how long) and
       saves nothing;
     - fetches the timeline and runs `analyseMatch` for the party members
       who were in the game;
     - saves the match (queue, start time, duration, patch), each player's
       stats and the stolen pentas in one batch
       (`statsRepo.saveMatchStats`), so a match is never half-saved;
       reprocessing a match overwrites its rows;
     - posts a summary (`formatMatchResults`) in the server's results
       channel (`bot/announce.ts`): the one set with `!setup`, else the
       system channel. A channel the bot can't view or send in is logged and
       skipped, and if neither works the post is skipped with a warning.
       Players are shown as mentions without pinging anyone.
   - It stops when the party is empty with no game in progress, or after an
     hour without a live game. The next ARAM presence update starts it
     again.

   The parties being watched and their current games are kept in Redis, so
   after a restart the `ready` handler resumes each watcher where it left
   off. The watchers themselves are held in memory, one per party, so this
   assumes a single bot process.

### Penta analysis (`src/features/pentas/analysis.ts`)

`analyseMatch(match, timeline, trackedPuuids)` returns, for each tracked
player in the match (keyed by `puuid`):

- champion, team, `win`, K/D/A, double/triple/quadra/penta kill counts,
  `largestMultiKill`, `largestKillingSpree` and `poroExplosions`, passed
  through from match-v5.
- `snowballsHit`, and `snowballsMissed` = snowball casts (summoner spell 32,
  either slot) minus hits, floored at 0.
- `stolenPentas`, only checked when `largestMultiKill >= 4`: the timeline is
  scanned for the player's 4-kill streaks (kills at most 10s apart,
  `MULTI_KILL_WINDOW_MS`), and any tracked player's kill within 30s after the
  streak ends (`PENTA_KILL_WINDOW_MS`) is recorded as a steal. Steals by
  untracked players are dropped, because `stolen_pentas` rows reference
  `users.id`.

`summariseMatch(matchId, match)` gives the match-level row: queue, start
time, duration in seconds and patch (`"15.24"` from `gameVersion`).

Migration `0005_backfill_matches` gave every match saved before the
`matches` table existed a placeholder row with only `match_id`, and
`processed_at` null, so the `match_id` foreign keys on `match_stats` and
`stolen_pentas` could be added. Saving the match again fills it in.

### Commands

All commands use the `!` prefix.

| Command        | Usage                | Description                                                                                                                                                              |
| -------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `!ping`        | `!ping`              | Replies "Pong!".                                                                                                                                                         |
| `!link`        | `!link <game name>`  | Links your League account: looks the game name up on the EUW tag (`Name` or `Name#EUW`), stores the PUUID and Riot ID. Refuses an account another member already linked. |
| `!history`     | `!history [@member]` | Fetches the last 10 ARAM matches for you (or the mentioned member, if they've linked an account) and replies with combined K/D/A.                                        |
| `!leaderboard` | `!leaderboard`       | Renders a pentas / stolen / lost / snowballs-missed table. Currently uses hard-coded sample data.                                                                        |
| `!setup`       | `!setup #channel`    | Sets the channel game results are posted in (default: the system channel). Needs Manage Server, and the bot must be able to post there.                                  |

### Account linking

Discord stopped returning League of Legends / Riot Games connections from
`GET /users/@me/connections` on 10 Jul 2026, with no replacement, so the
bot can't read a member's League account from Discord any more.

- **`!link <game name>`** (`src/bot/commands/link.ts`) is how members link.
  `linkRiotAccount` looks the name up on the EUW tag via Riot's account API
  and upserts the `users` row with the PUUID and `Name#EUW`. A name with
  another tag is refused, as is an account another member has linked.
- **Discord sign-in** (`src/web/server.ts`): `GET /auth/discord` redirects to
  Discord's consent screen with the `identify` scope only and a random
  `state`, also kept in a signed 10-minute cookie. `GET /auth/discord/callback`
  rejects the request unless its `state` matches the cookie (so nobody can
  make another person's browser finish a flow they started), then exchanges
  the code, reads the user and saves them with `registerDiscordUser` (Discord
  ID and name, keeping any linked League account). The success page tells
  them to run `!link` if they haven't. Sign-in never fails for lack of a
  League account.

### Website (`web/`, served by `src/web/server.ts`)

- `GET /` is the landing page; `/privacy` and `/terms` are the privacy
  policy and terms of service. They're static files from `web/dist`, so run
  `npm run build:web` first.
- `GET /healthz` is for the host's health check: `200` with
  `{ "discord": "ready", "redis": "ok" }` when the bot is connected to
  Discord and Redis answers a `PING` within 2 seconds, otherwise `503` with
  the same fields showing what's wrong.
- `GET /invite` redirects to Discord's add-bot screen, built from
  `CLIENT_ID` with the View Channels, Send Messages and Read Message History
  permissions.
- The privacy and terms pages are written out in
  `web/src/pages/Privacy.tsx` and `Terms.tsx`. Keep them in sync with
  `PRIVACY_POLICY.md` and `TERMS_OF_SERVICE.md`.

Static files (`src/web/assets` and `web/dist`) are served relative to the
working directory, so run the bot from the repo root.

### Data storage

**Postgres (Neon), via Drizzle ORM** (`src/infra/db/schema.ts`):

- `users` - Discord ID/name, linked League name and `puuid`.
- `match_stats` - per-user, per-match penta kills and snowball hits/misses
  (unique per `user_id` + `match_id`).
- `stolen_pentas` - a penta stolen from one tracked user by another, with
  the in-game timestamp.
- `guild_settings` - one row per server: the results channel set with
  `!setup`, plus `timezone` and `dashboard_share_token` (not used yet).

**Redis, via ioredis** (`src/features/games/partyStore.ts`):

- `<partyId>` - hash of who's in a Discord party's ARAM session:
  `{ [discordId]: puuid, ..., updatedAt, guildId }`.
- `game:<partyId>` - the party's game in progress, as JSON
  `{ matchId, puuids, guildId }` (expires after 24h).
- `watching-parties` - set of party ids with a watcher running, used to
  resume them after a restart.
- `match:<id>` - claim that a match is being handled (expires after 24h),
  so it's only saved and posted once.

### Riot API (`src/riot/client.ts`)

The API key is sent as the `X-Riot-Token` header, never in the URL.
Match-v5 calls go to `RIOT_BASE_API` (regional routing, e.g.
`https://europe.api.riotgames.com`). Spectator-v5 is platform-routed and
defaults to EUW (`https://euw1.api.riotgames.com`). Riot ID lookups always
use the `EUW` tag through `europe` (`RIOT_TAG_LINE`): the bot is only run
for EUW players, so the tag is fixed on purpose rather than parsed from the
Riot ID. Linked accounts are stored with their full Riot ID (`Name#EUW`).

## Setup

```bash
npm install
```

Copy `.env.sample` to `.env` and fill in:

| Variable                                     | Required | Purpose                                                                       |
| -------------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| `DISCORD_TOKEN`                              | yes      | Bot token                                                                     |
| `CLIENT_ID`, `CLIENT_SECRET`, `REDIRECT_URI` | yes      | Discord OAuth2 app credentials (account linking)                              |
| `SESSION_SECRET`                             | yes      | Signs the OAuth state cookie; any long random string                          |
| `RIOT_API_KEY`                               | yes      | Riot API key (development keys expire every 24h)                              |
| `RIOT_BASE_API`                              | yes      | Regional routing host, e.g. `https://europe.api.riotgames.com`                |
| `DATABASE_URL`                               | yes      | Neon/Postgres connection string                                               |
| `REDIS_URL`                                  | no       | Redis connection string; defaults to `localhost:6379`                         |
| `PORT`                                       | no       | OAuth web server port; defaults to `3000`                                     |
| `LOG_LEVEL`                                  | no       | `error`, `warn`, `info` (default), `debug` ... - see Logging                  |
| `LOG_FILE`                                   | no       | JSON-lines log file; defaults to `logs/penta-bot.log`, empty turns it off     |
| `SEQ_URL`, `SEQ_API_KEY`                     | no       | Send logs to Seq, e.g. `http://localhost:5341`; API key only if Seq needs one |
| `APP_ID`, `PUBLIC_KEY`                       | no       | In `.env.sample` but not currently used                                       |
| `DEV_PUUID`                                  | no       | Only for `npm run riot:example`                                               |

The bot needs the **Presence**, **Server Members** and **Message Content**
privileged intents enabled in the Discord developer portal.

Apply the migrations in `drizzle/` to your database:

```bash
npm run db:migrate
```

After changing `src/infra/db/schema.ts`, run `npm run db:generate` to write
a new migration, review the SQL, commit it, then `npm run db:migrate`.
`db:push` still exists for throwaway databases, but a database set up with
it has no migration history: `db:migrate` then fails with "already exists".
For a dev database, drop the tables and run `db:migrate` instead.

### Run

```bash
npm run dev        # runs src/ directly with tsx, restarting on changes
```

or build and run the compiled output:

```bash
npm run build      # tsc -p tsconfig.build.json -> dist/, then the website -> web/dist/
npm run start      # node dist/index.js
```

### Other scripts

| Script                  | What it does                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run typecheck`     | Type-checks src, tests, scripts and web/ without emitting                                         |
| `npm run build:web`     | Builds only the website into `web/dist/`                                                          |
| `npm run dev:web`       | Vite dev server for the website; proxies `/auth`, `/invite` and `/assets` to the bot on port 3000 |
| `npm run lint`          | ESLint                                                                                            |
| `npm run format`        | Prettier (`format:check` to verify only)                                                          |
| `npm run riot:example`  | Fetches `DEV_PUUID`'s latest ARAM match and timeline                                              |
| `npm run redis:example` | Writes and reads an example party hash                                                            |
| `npm run docker:build`  | Builds the production Docker image (see Docker)                                                   |
| `npm run docker:run`    | Runs that image with your `.env` on port 3000                                                     |
| `npm run seq:up`        | Starts Seq, the local log viewer, with Docker Compose (see Logging)                               |
| `npm run seq:down`      | Stops Seq; its saved logs are kept for next time                                                  |

## Docker

The `Dockerfile` builds one image that runs the bot and its website together,
the same as `npm run start`. This is what gets deployed.

```bash
npm run docker:build   # docker build -t penta-bot .
npm run docker:run     # runs it with your .env on port 3000
```

Then open http://localhost:3000. `docker:run` runs:

```bash
docker run --rm --init --name penta-bot --env-file .env -e LOG_FILE= -e SEQ_URL= -p 3000:3000 penta-bot
```

`--init` passes Ctrl+C on to the bot, which shuts down cleanly, as it
does for `docker stop`. `--rm` deletes the container when it
stops, and `--name` lets you run `docker logs penta-bot` or
`docker stop penta-bot` from another terminal.

How the image is built:

- **Build stage:** `npm ci`, `npm run build` (bot into `dist/`, website into
  `web/dist/`), then the dev dependencies are removed.
- **Run stage:** copies `dist/`, `web/dist/`, `src/web/assets/` and the
  production `node_modules` into `/app`, and runs `node dist/index.js` as the
  unprivileged `node` user. The server listens on `PORT` (default `3000`).
- **Health check:** Docker polls `/healthz` every 30 seconds and marks the
  container unhealthy after 3 failures (`docker ps` shows it). Hosts with
  their own HTTP check can point it at `/healthz` instead.
- **Config** comes from environment variables only. `.dockerignore` keeps
  `.env` out of the image, so pass it with `--env-file` or set the variables
  on the host.

Things to know when running it:

- **`localhost` means the container itself.** If `REDIS_URL` (or `SEQ_URL`)
  points at a service on your machine, use `host.docker.internal` instead,
  e.g. `REDIS_URL=redis://host.docker.internal:6379`. Without a reachable
  Redis, ioredis logs connection errors on repeat.
- **File logging is off** (`LOG_FILE` is empty in the image), so logs go to
  stdout: `docker logs penta-bot` locally, or the host's log viewer. The
  `-e LOG_FILE=` above stops a `LOG_FILE` in your `.env` turning it back on,
  because the `node` user can't write a `logs/` folder in `/app`.
- **It logs in as the real bot.** With your real `DISCORD_TOKEN`, stop
  `npm run dev` first, or both copies will track the same games.
- **A failed Discord login exits the process**, and the website goes down
  with it. On a host that restarts crashed containers, a bad token means a
  restart loop.

## Logging

Logging uses [Winston](https://github.com/winstonjs/winston) through
`createLogger()` in `src/lib/logger.ts`. `index.ts` creates one logger and
passes it down in `BotContext`, like the other clients. Each event is a
message template plus properties:

```ts
log.info("{username} joined party {partyId}", { username, partyId, puuid });
```

Keep values in properties rather than building the message string yourself:
the viewers below group events by template and let you filter on any
property. Errors go in as `{ err }`; their message, stack and extra fields
(such as `HttpError`'s `status`) are kept.

Events go to:

- **the console**, with the template filled in;
- **a JSON-lines file** (`LOG_FILE`, default `logs/penta-bot.log`, rotated
  at 10 MB, 5 files kept);
- **[Seq](https://datalust.co/seq)** when `SEQ_URL` is set: a local web UI
  for searching events and expanding the data each one captured.

### Seeing what happened in a game

```bash
npm run seq:up             # Seq on http://localhost:5341
# in .env: SEQ_URL=http://localhost:5341 and LOG_LEVEL=debug
npm run dev
```

Every tracking event carries the `partyId`, so in Seq a filter like
`partyId = 'abc'` shows one session's whole story in order: players
joining and leaving the party, the watcher starting, each game it finds,
spectator retries, each game ending, and the analysis results. Filter on
`matchId` for a single game's processing. Click an event to see all of its
properties.

A few properties are there to check assumptions against real data:

- `leagueDetails` / `leagueState` / `leaguePartyId` on "Presence update" -
  what League's Discord presence shows in the lobby, in game and between
  games.
- `gameQueueConfigId`, `participantCount` and `participantsWithPuuid` on
  "Party ... is in game ..." - whether spectator-v5 returns what the
  watcher relies on (`participantsWithPuuid` should equal
  `participantCount`).
- `publishDelayMs` on "Match ... published after ..." - how long match-v5
  takes, to check the 10-minute wait is long enough.

| Level   | What's logged                                                                   |
| ------- | ------------------------------------------------------------------------------- |
| `error` | Failures the bot recovers from (Redis down, `!history` or account link failing) |
| `warn`  | Failed Riot requests, spectator retries, a watcher idling out, match not found  |
| `info`  | Each step of tracking a game, commands run, accounts linked, startup            |
| `debug` | Every presence update, Riot request and watcher poll; each player's saved stats |

Not logged: tokens, the Riot API key (it's sent as a header, never in the
URL), and full Riot response bodies (timelines run to megabytes). Logs do
contain Discord IDs, usernames and PUUIDs, so keep them local.

## Testing

```bash
npm test               # Vitest
npm run test:coverage  # + coverage table in the terminal and coverage/coverage-summary.json
```

Vitest runs the TypeScript as native ESM, the same way `tsx` runs the bot;
no database, Redis or Discord connection is needed. Tests pass fakes for dependencies (`trackingDeps()` in
`test/helpers.ts`). Riot calls go through the real `createRiotClient`, with
`fetch` stubbed to return fixture data by URL (`fakeRiot()`).

### Fixtures (`test/fixtures/`)

- **`scenarios.ts`** - small synthetic matches built with `riot.ts`, one per
  rule: snowball maths, the 10s streak and 30s steal-window boundaries, two
  quads in one game, untracked stealers, and so on.
- **`example.ts`** - a real Riot timeline (match `EUW1_7228304229`).
- **`pentaAchieved.ts`** / **`pentaStolen.ts`** - shorter Riot-format
  timelines: a clean penta, and a quad whose 5th kill is taken by a teammate.
- **`timelineMatch.ts`** - builds match data from a timeline, using Riot's
  own `CHAMPION_SPECIAL_KILL` events for multikills, and turns these
  fixtures into scenarios (`exampleScenarios.ts`, `pentaScenarios.ts`).

### Known-bug tests

A scenario with `knownBug` set (or an `it.fails` test) describes the
**correct** behaviour that the code doesn't produce yet. Vitest reports it as
an "expected fail" while it still fails. When you fix the bug it will start
failing; remove the `knownBug` / `it.fails` marker and it becomes a normal test.

## CI and releases

- **CI** (`.github/workflows/ci.yml`) runs on every pull request: `npm ci`,
  type-check, build and tests with coverage, on the Node version in `.nvmrc`.
- **Releases** are managed by
  [Release Please](https://github.com/googleapis/release-please)
  (`.github/workflows/release-please.yml`, configured in
  `release-please-config.json`). Each push to `main` opens or updates a
  release PR that bumps `package.json` and writes `CHANGELOG.md`. Merging it
  tags the version (no `v` prefix, e.g. `1.1.0-rc.0`) and creates a draft
  GitHub release for you to review and publish.

### Release candidates

Releases are cut as **release candidates** first. Each release PR produces
the next `-rc.N` of the upcoming version, published as a GitHub pre-release.
A final version is only made when you promote it.

Release Please reads [Conventional Commits](https://www.conventionalcommits.org/)
on `main` (with squash merges, that's the PR title):

| Commit / PR title                            | From `1.0.0` | From `1.1.0-rc.0`          |
| -------------------------------------------- | ------------ | -------------------------- |
| `fix:`, `perf:` or `refactor:`               | `1.0.1-rc.0` | `1.1.0-rc.1`               |
| `feat:`                                      | `1.1.0-rc.0` | `1.1.0-rc.1`               |
| `feat!:` or a `BREAKING CHANGE:` footer      | `2.0.0-rc.0` | `2.0.0-rc.0`               |
| `release:` with a `Release-As: X.Y.Z` footer | `X.Y.Z`      | `X.Y.Z`, the final release |
| `docs:`, `test:`, `chore:`, `ci:` ...        | no release   | no release                 |

A bigger change during an RC moves the cycle up a level, e.g. a `feat:`
during `1.0.1-rc.N` gives `1.1.0-rc.N`, and a `feat!:` during `1.1.0-rc.N`
gives `2.0.0-rc.N`. Release Please keeps the current RC number rather than
restarting at `rc.0`, so `1.1.0-rc.2` + `feat!:` is `2.0.0-rc.2`.

**Promoting an RC** to a final release: push a `release:` commit whose
`Release-As` footer is the RC's version without the suffix, then merge the
release PR it opens.

```bash
# .release-please-manifest.json says 1.1.0-rc.2
git commit --allow-empty -m "release: 1.1.0" -m "Release-As: 1.1.0"
```

The commit has to be a `release:` (or another type that shows in the
changelog). Release Please skips commits whose type is hidden, so
`chore: ... Release-As: 1.1.0` would do nothing. After a final release, the
next `fix:` or `feat:` starts a new RC cycle.

Each RC's changelog entry only lists the commits since the previous RC, so a
final version's entry is short. The RC entries before it hold the details.

## Known gaps / in progress

- **Game watchers assume one bot process.** Running two would start two
  watchers per party. The match claim still stops a game being saved twice,
  but each process would spend Riot calls on it.
- **A game that fails to process is dropped.** If match-v5 still errors
  after its retries (or gives a 403 for anything but Mayhem), or saving
  fails, the watcher logs it and moves on.
- **No stats for ARAM: Mayhem.** Riot's match-v5 refuses those matches
  (403), and leaves them out of match-id lists too. Games are still asked
  for first, so full results will start working if Riot opens them up.
- **Not yet checked against a live spectator response:** the watcher relies
  on spectator-v5 returning `gameQueueConfigId` and each participant's
  `puuid`. If participants lack a `puuid`, only the member who was asked
  about is tracked for that game.
- Players without a Discord party id are each watched as a party of one.
  If two of them are in the same game, only the first watcher to see it
  tracks it (`claimMatch`), so the results cover just that player.
- `!history` sums the K/D/A of `participants[0]` in each match rather than
  the requested player's participant.
- `!leaderboard` shows hard-coded sample data; there's no leaderboard query
  yet.
- Commands use the `!` prefix, which needs the privileged Message Content
  intent; slash commands would remove that need.
