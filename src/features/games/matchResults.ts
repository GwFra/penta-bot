// What happens once a tracked game has ended: wait for match-v5 to publish
// it, analyse it for the tracked players, save their stats and post a
// summary. Called by the game watcher (watcher.ts).
//
// Riot doesn't publish ARAM: Mayhem matches to API keys like ours: match-v5
// answers 403 for them. Those games get a basic message built from what the
// spectator API showed instead (formatBasicResults). They are still asked
// for first, so full results start working if Riot opens them up.
import type { User } from "../../infra/db/schema.ts";
import { HttpError, isTransientHttpError } from "../../lib/http.ts";
import type { Logger } from "../../lib/logger.ts";
import { pollUntil, withRetry } from "../../lib/retry.ts";
import {
  ARAM_MAYHEM_QUEUE,
  queueName,
  type RiotClient,
} from "../../riot/client.ts";
import type { RiotMatch } from "../../riot/types.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import {
  analyseMatch,
  summariseMatch,
  type MatchResultSummary,
  type MatchSummary,
} from "../pentas/analysis.ts";
import {
  formatBasicResults,
  formatMatchResults,
} from "../pentas/resultsMessage.ts";
import type { PlayerStats, StatsRepo } from "../pentas/statsRepo.ts";
import type { CurrentGame } from "./partyStore.ts";

// How often to ask match-v5 whether the match has been published, and for
// how long - it's usually there within a few minutes of the game ending.
export const MATCH_POLL_INTERVAL_MS = 30_000;
export const MATCH_PUBLISH_TIMEOUT_MS = 10 * 60_000;
// How long one request keeps retrying a 429 or 5xx before giving up.
export const RIOT_RETRY_MAX_MS = 2 * 60_000;

// Posts a message in a server's results channel (see bot/announce.ts).
// Failures are logged there, not thrown. logContext is added to those logs
// (e.g. the matchId), so a post can be traced back to its game.
export type Announce = (
  guildId: string | undefined,
  content: string,
  logContext?: Record<string, unknown>,
) => Promise<void>;

export interface MatchDeps {
  users: Pick<UserRepo, "getUserByPuuid">;
  stats: Pick<StatsRepo, "saveMatchStats">;
  riot: RiotClient;
  announce: Announce;
  logger: Logger;
}

// Returns the analysis, or undefined if there was none: the match was never
// published, or Riot doesn't publish its queue (then a basic message is
// posted). Other Riot errors are thrown, once retries run out for 429s and
// 5xx.
export async function processMatch(
  { matchId, puuids, guildId, queueId, startedAt }: CurrentGame,
  { users, stats, riot, announce, logger }: MatchDeps,
): Promise<MatchResultSummary[] | undefined> {
  const log = logger.child({ matchId, guildId });
  const mode = queueName(queueId);
  // Retries rate limits and server errors; a 403 or 404 comes straight back.
  const retrying = <T>(what: string, fn: () => Promise<T>) =>
    withRetry(fn, {
      maxDurationMs: RIOT_RETRY_MAX_MS,
      retryIf: isTransientHttpError,
      onRetry: (err, delayMs, attempt) =>
        log.warn(
          "Fetching {what} failed (attempt {attempt}), retrying in {delayMs}ms",
          {
            what,
            attempt,
            delayMs,
            err,
          },
        ),
    });

  // Measured from when the watcher saw the game end, so it runs up to one
  // poll interval behind the real end of the game.
  const waitStartedAt = Date.now();
  let matchData: RiotMatch | undefined;
  try {
    matchData = await pollUntil(
      async () => {
        const match = await retrying("match", () =>
          getPublishedMatch(riot, matchId),
        );
        if (!match) log.debug("Match {matchId} isn't published yet");
        return match;
      },
      {
        intervalMs: MATCH_POLL_INTERVAL_MS,
        maxDurationMs: MATCH_PUBLISH_TIMEOUT_MS,
      },
    );
  } catch (err) {
    if (
      queueId === ARAM_MAYHEM_QUEUE &&
      err instanceof HttpError &&
      err.status === 403
    ) {
      log.warn(
        "Riot doesn't publish {mode} match {matchId}, posting a basic message",
        { mode },
      );
      const usersByPuuid = await findUsers(puuids, users);
      await announce(
        guildId,
        formatBasicResults(matchId, mode, puuids, usersByPuuid, {
          durationMs: startedAt ? Date.now() - startedAt : undefined,
        }),
        { matchId },
      );
      return;
    }
    throw err;
  }
  if (matchData) {
    log.info("Match {matchId} published after {publishDelayMs}ms", {
      publishDelayMs: Date.now() - waitStartedAt,
    });
  } else {
    log.warn("Match {matchId} wasn't published within {timeoutMs}ms", {
      timeoutMs: MATCH_PUBLISH_TIMEOUT_MS,
    });
    return;
  }

  const matchTimeline = await retrying("timeline", () =>
    riot.getTimeline(matchId),
  );
  const results = analyseMatch(matchData, matchTimeline, puuids);
  log.info("Analysed match {matchId} for {playerCount} tracked players", {
    playerCount: puuids.length,
    results,
  });

  const usersByPuuid = await findUsers(
    results.map((r) => r.puuid),
    users,
  );
  await saveResults(
    summariseMatch(matchId, matchData),
    results,
    usersByPuuid,
    stats,
    log,
  );
  await announce(
    guildId,
    formatMatchResults(
      matchId,
      results,
      usersByPuuid,
      queueName(matchData.info.queueId ?? queueId),
    ),
    { matchId },
  );
  return results;
}

// match-v5 answers 404 until it has published the match.
async function getPublishedMatch(
  riot: RiotClient,
  matchId: string,
): Promise<RiotMatch | undefined> {
  try {
    return await riot.getMatch(matchId);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return undefined;
    throw err;
  }
}

// The users rows for the given players, keyed by puuid. Every tracked
// player came from the users table, so a miss means they unlinked mid-game.
async function findUsers(
  puuids: string[],
  users: MatchDeps["users"],
): Promise<Map<string, User>> {
  const found = await Promise.all(puuids.map((p) => users.getUserByPuuid(p)));
  return new Map(
    found.filter((u): u is User => u?.puuid != null).map((u) => [u.puuid!, u]),
  );
}

async function saveResults(
  match: MatchSummary,
  results: MatchResultSummary[],
  usersByPuuid: Map<string, User>,
  stats: MatchDeps["stats"],
  log: Logger,
): Promise<void> {
  const players = results.flatMap(
    ({ puuid, stolenPentas: _steals, ...playerStats }): PlayerStats[] => {
      const user = usersByPuuid.get(puuid);
      if (!user) {
        log.warn("No user found for {puuid}, not saving their stats", {
          puuid,
        });
        return [];
      }
      return [{ ...playerStats, userId: user.id }];
    },
  );
  const stolenPentas = results.flatMap((r) =>
    r.stolenPentas.flatMap((s) => {
      const by = usersByPuuid.get(s.stolenBy);
      const from = usersByPuuid.get(s.stolenFrom);
      return by && from
        ? [{ stolenBy: by.id, stolenFrom: from.id, timestamp: s.timestamp }]
        : [];
    }),
  );
  if (!players.length) {
    log.warn("No tracked users left in match {matchId}, nothing to save");
    return;
  }

  try {
    log.debug("Saving stats for {playerCount} players", {
      playerCount: players.length,
      stolenPentas: stolenPentas.length,
    });
    await stats.saveMatchStats({ match, players, stolenPentas });
    log.info("Saved stats for match {matchId}");
  } catch (err) {
    log.error("Failed to save stats for match {matchId}", { err });
  }
}
