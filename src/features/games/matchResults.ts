// What happens once a tracked game has ended: wait for match-v5 to publish
// it, analyse it for the tracked players, save their stats and post a
// summary. Called by the game watcher (watcher.ts).
import type { User } from "../../infra/db/schema.ts";
import { HttpError } from "../../lib/http.ts";
import type { Logger } from "../../lib/logger.ts";
import { pollUntil } from "../../lib/retry.ts";
import type { RiotClient } from "../../riot/client.ts";
import type { RiotMatch } from "../../riot/types.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import { analyseMatch, type MatchResultSummary } from "../pentas/analysis.ts";
import { formatMatchResults } from "../pentas/resultsMessage.ts";
import type { StatsRepo } from "../pentas/statsRepo.ts";

// How often to ask match-v5 whether the match has been published, and for
// how long - it's usually there within a few minutes of the game ending.
export const MATCH_POLL_INTERVAL_MS = 30_000;
export const MATCH_PUBLISH_TIMEOUT_MS = 10 * 60_000;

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

// Returns the analysis, or undefined if the match was never published.
// Riot errors other than "not published yet" (404) are thrown.
export async function processMatch(
  matchId: string,
  trackedPuuids: string[],
  guildId: string | undefined,
  { users, stats, riot, announce, logger }: MatchDeps,
): Promise<MatchResultSummary[] | undefined> {
  const log = logger.child({ matchId, guildId });

  // Measured from when the watcher saw the game end, so it runs up to one
  // poll interval behind the real end of the game.
  const waitStartedAt = Date.now();
  const matchData = await pollUntil(
    async () => {
      const match = await getPublishedMatch(riot, matchId);
      if (!match) log.debug("Match {matchId} isn't published yet");
      return match;
    },
    {
      intervalMs: MATCH_POLL_INTERVAL_MS,
      maxDurationMs: MATCH_PUBLISH_TIMEOUT_MS,
    },
  );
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

  const matchTimeline = await riot.getTimeline(matchId);
  const results = analyseMatch(matchData, matchTimeline, trackedPuuids);
  log.info("Analysed match {matchId} for {playerCount} tracked players", {
    playerCount: trackedPuuids.length,
    results,
  });

  const usersByPuuid = await findUsers(results, users);
  await saveResults(matchId, results, usersByPuuid, stats, log);
  await announce(guildId, formatMatchResults(matchId, results, usersByPuuid), {
    matchId,
  });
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

// The users rows for the analysed players, keyed by puuid. Every tracked
// player came from the users table, so a miss means they unlinked mid-game.
async function findUsers(
  results: MatchResultSummary[],
  users: MatchDeps["users"],
): Promise<Map<string, User>> {
  const found = await Promise.all(
    results.map((r) => users.getUserByPuuid(r.discordId ?? "")),
  );
  return new Map(
    found.filter((u): u is User => u?.puuid != null).map((u) => [u.puuid!, u]),
  );
}

async function saveResults(
  matchId: string,
  results: MatchResultSummary[],
  usersByPuuid: Map<string, User>,
  stats: MatchDeps["stats"],
  log: Logger,
): Promise<void> {
  try {
    await Promise.all(
      results.map((r) => {
        const user = usersByPuuid.get(r.discordId ?? "");
        if (!user) {
          log.warn("No user found for {puuid}, not saving their stats", {
            puuid: r.discordId,
          });
          return;
        }
        const stolenPentas = r.stolenPentas.flatMap((s) => {
          const by = usersByPuuid.get(s.stolenBy);
          const from = usersByPuuid.get(s.stolenFrom);
          return by && from
            ? [{ stolenBy: by.id, stolenFrom: from.id, timestamp: s.timestamp }]
            : [];
        });
        log.debug("Saving stats for user {userId}", {
          userId: user.id,
          pentaKills: r.pentaKills,
          stolenPentas: stolenPentas.length,
        });
        return stats.saveMatchStats({
          userId: user.id,
          matchId,
          pentaKills: r.pentaKills,
          snowballsHit: r.snowballsHit,
          snowballsMissed: r.snowballsMissed,
          stolenPentas,
        });
      }),
    );
    log.info("Saved stats for match {matchId}");
  } catch (err) {
    log.error("Failed to save stats for match {matchId}", { err });
  }
}
