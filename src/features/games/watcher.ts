// Watches a Discord party's ARAM session for games, using the spectator
// API rather than Discord presence to decide when each game starts and
// ends - presence drops out mid-game, and may not change at all between
// back-to-back games.
//
// Every POLL_INTERVAL_MS, one spectator call per party:
// - no game in progress: ask about one party member (taking turns). If
//   they're in an ARAM, claim its match id and record it as the party's
//   current game, with the party members who are in it.
// - game in progress: ask about one of its players. Once it 404s (or they're
//   in a different game), the game is over: process it (matchResults.ts).
// It stops when the party is empty with no game in progress, or after
// WATCH_IDLE_TIMEOUT_MS without seeing a live game. Anything worth keeping
// across a restart (the parties being watched and their current games)
// lives in Redis - see resume(). stop() (on shutdown) ends every watcher
// at its next check but leaves that state alone, so they resume on the
// next start.
//
// One watcher per party, held in memory: this assumes a single bot process.
import { sleep, withRetry } from "../../lib/retry.ts";
import { isAramQueue, toMatchId } from "../../riot/client.ts";
import type { ActiveGame } from "../../riot/types.ts";
import type { MatchResultSummary } from "../pentas/analysis.ts";
import { processMatch, type MatchDeps } from "./matchResults.ts";
import type { PartyStore } from "./partyStore.ts";

export const POLL_INTERVAL_MS = 30_000;
// Long enough to sit in a lobby or queue between games; any ARAM presence
// update starts a stopped watcher again.
export const WATCH_IDLE_TIMEOUT_MS = 60 * 60_000;

export interface WatcherDeps extends MatchDeps {
  parties: PartyStore;
}

export function createGameWatchers(deps: WatcherDeps) {
  const running = new Map<string, Promise<MatchResultSummary[][]>>();
  const shutdown = new AbortController();

  // Starts watching the party unless it's already being watched. Resolves,
  // when the watcher stops, with the results of every game it processed.
  const watch = (partyId: string): Promise<MatchResultSummary[][]> => {
    if (shutdown.signal.aborted) {
      deps.logger.debug("Shutting down, not watching party {partyId}", {
        partyId,
      });
      return Promise.resolve([]);
    }
    const existing = running.get(partyId);
    if (existing) {
      deps.logger.debug("Party {partyId} is already being watched", {
        partyId,
      });
      return existing;
    }

    const run = watchParty(partyId, deps, shutdown.signal)
      .catch((err) => {
        deps.logger.error("Watcher for party {partyId} crashed", {
          partyId,
          err,
        });
        return [];
      })
      .finally(() => running.delete(partyId));
    running.set(partyId, run);
    return run;
  };

  return {
    watch,

    // Restarts the watchers that were running when the bot last stopped.
    async resume(): Promise<string[]> {
      const partyIds = await deps.parties.listWatching();
      for (const partyId of partyIds) void watch(partyId);
      return partyIds;
    },

    // For shutdown: stops every watcher at its next check (a game being
    // processed is finished first) and starts no new ones. They stay
    // listed in Redis, so resume() restarts them on the next start.
    async stop(): Promise<void> {
      shutdown.abort();
      await Promise.all(running.values());
    },
  };
}

export type GameWatchers = ReturnType<typeof createGameWatchers>;

async function watchParty(
  partyId: string,
  deps: WatcherDeps,
  signal: AbortSignal,
): Promise<MatchResultSummary[][]> {
  const { parties, riot, logger } = deps;
  const log = logger.child({ partyId });
  const processed: MatchResultSummary[][] = [];

  const spectate = (puuid: string): Promise<ActiveGame | null> =>
    withRetry(() => riot.getActiveGame(puuid), {
      onRetry: (err, delayMs, attempt) =>
        log.warn("Spectator check {attempt} failed, retrying in {delayMs}ms", {
          puuid,
          attempt,
          delayMs,
          err,
        }),
    });

  await parties.markWatching(partyId);
  const startedAt = Date.now();
  const resumedGame = await parties.getCurrentGame(partyId);
  if (resumedGame) {
    log.info("Resuming game {matchId} recorded by an earlier watcher", {
      matchId: resumedGame.matchId,
      puuids: resumedGame.puuids,
    });
  } else {
    log.info("Watching party {partyId} for games");
  }
  let lastActiveAt = startedAt;
  let turn = 0;
  // Added to the stop logs so a session's outcome is visible in one event.
  const summary = () => ({
    gamesProcessed: processed.length,
    watchedForMs: Date.now() - startedAt,
  });

  try {
    while (true) {
      if (signal.aborted) {
        log.info("Shutting down, will resume party {partyId}", summary());
        break;
      }
      const party = await parties.getParty(partyId);
      const game = await parties.getCurrentGame(partyId);
      const puuids = Object.values(party.members);

      if (!game && puuids.length === 0) {
        log.info("Party {partyId} has left ARAM, stopping", summary());
        break;
      }
      if (Date.now() - lastActiveAt > WATCH_IDLE_TIMEOUT_MS) {
        log.warn("No game seen for {idleMs}ms, stopping", {
          idleMs: WATCH_IDLE_TIMEOUT_MS,
          droppedMatchId: game?.matchId,
          ...summary(),
        });
        break;
      }

      try {
        if (game) {
          const active = await spectate(game.puuids[0]);
          if (active && toMatchId(active.gameId) === game.matchId) {
            lastActiveAt = Date.now();
            log.debug("Game {matchId} is still live", {
              matchId: game.matchId,
            });
          } else {
            log.info("Game {matchId} is over ({reason})", {
              matchId: game.matchId,
              reason: active
                ? "player is in another game"
                : "spectator returned 404",
              nextMatchId: active ? toMatchId(active.gameId) : undefined,
            });
            // Cleared first: if processing fails, the game is dropped
            // rather than retried forever.
            await parties.clearCurrentGame(partyId);
            try {
              const results = await processMatch(game, deps);
              if (results) processed.push(results);
            } catch (err) {
              log.error("Failed to process match {matchId}, dropping it", {
                matchId: game.matchId,
                err,
              });
            }
            lastActiveAt = Date.now();
          }
        } else {
          const puuid = puuids[turn++ % puuids.length];
          const active = await spectate(puuid);
          if (active && isAramQueue(active.gameQueueConfigId)) {
            lastActiveAt = Date.now();
            const matchId = toMatchId(active.gameId);
            // The member we asked about is in it, whatever the participant
            // list says.
            const playing = new Set(active.participants.map((p) => p.puuid));
            const inGame = puuids.filter((p) => p === puuid || playing.has(p));
            // The spectator fields this relies on, until a live response
            // has confirmed them.
            const spectatorShape = {
              gameQueueConfigId: active.gameQueueConfigId,
              participantCount: active.participants.length,
              participantsWithPuuid: active.participants.filter((p) => p.puuid)
                .length,
            };
            if (await parties.claimMatch(matchId)) {
              await parties.setCurrentGame(partyId, {
                matchId,
                puuids: inGame,
                guildId: party.guildId,
                queueId: active.gameQueueConfigId,
                // 0 while the game is loading; when we first saw it is
                // within a poll interval of that.
                startedAt: active.gameStartTime || Date.now(),
              });
              log.info("Party {partyId} is in game {matchId}", {
                matchId,
                puuids: inGame,
                ...spectatorShape,
              });
            } else {
              log.debug("Game {matchId} is tracked by another party", {
                matchId,
                ...spectatorShape,
              });
            }
          } else if (active) {
            log.debug("{puuid} is in a non-ARAM game, ignoring it", {
              puuid,
              queue: active.gameQueueConfigId,
            });
          } else {
            log.debug("{puuid} isn't in a game", { puuid });
          }
        }
      } catch (err) {
        log.error("Failed to check party {partyId}'s game, retrying", {
          err,
        });
      }

      await sleep(POLL_INTERVAL_MS, signal);
    }
  } finally {
    // Left marked on shutdown, so resume() picks the party up again.
    if (!signal.aborted) await parties.unmarkWatching(partyId);
  }
  return processed;
}
