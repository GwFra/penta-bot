// Automatic game tracking, driven by Discord presence updates (see
// bot/events/presenceUpdate.ts):
// 1. A tracked user enters an ARAM lobby -> handleGameStart adds them to
//    their Discord party's hash in Redis.
// 2. They leave the game -> handleGameEnd confirms the game is over, finds
//    and claims the match, analyses it for everyone in the party, saves the
//    stats and posts them in the server's system channel.
import type { Guild, Presence } from "discord.js";
import type { User } from "../../infra/db/schema.ts";
import type { Logger } from "../../lib/logger.ts";
import { withRetry } from "../../lib/retry.ts";
import type { RiotClient } from "../../riot/client.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import { analyseMatch, type MatchResultSummary } from "../pentas/analysis.ts";
import { formatMatchResults } from "../pentas/resultsMessage.ts";
import type { StatsRepo } from "../pentas/statsRepo.ts";
import type { PartyStore } from "./partyStore.ts";

export const MOCK_PARTY_ID = "EXAMPLE_PARTY_ID";

export interface GameTrackingDeps {
  users: Pick<UserRepo, "getUserByDiscordId" | "getUserByPuuid">;
  stats: Pick<StatsRepo, "saveMatchStats">;
  parties: PartyStore;
  riot: RiotClient;
  logger: Logger;
}

// True when the presence is showing an in-progress ARAM (details === "ARAM").
export const isInAram = (presence: Presence | null): boolean =>
  Boolean(
    presence?.activities?.some(
      (a) => a.name === "League of Legends" && a.details === "ARAM",
    ),
  );

// A tracked user transitioned into ARAM lobby initially and is added to the redis hget
export async function handleGameStart(
  presence: Presence,
  { users, parties, logger }: GameTrackingDeps,
): Promise<void> {
  const user = await users.getUserByDiscordId(presence.userId);

  // Potentially ignore this if party.id is undefined
  // Might also need to include the data from the party to see if specific member exist and remove them if the state changes
  const partyId = presence.activities[0].party?.id || MOCK_PARTY_ID;
  // Every event below carries these, so a game can be followed in Seq by
  // filtering on partyId.
  const log = logger.child({
    partyId,
    discordId: presence.userId,
    username: presence.user?.username,
  });
  if (!user?.puuid || !partyId) {
    log.info("{username} entered ARAM but hasn't linked a League account");
    return;
  }

  try {
    // TODO: Needs to handle people leaving lobby's but this can come later
    // Potential overwrite existing hash when state changes based on party id and the data it gives back to display
    // Party id should remain once the game ends and people are in the lobby
    // Might change state between ending and being in a lobby - will have to test
    await parties.addPlayer(partyId, presence.userId, user.puuid);
    log.info("{username} joined party {partyId}", {
      puuid: user.puuid,
      usedMockPartyId: partyId === MOCK_PARTY_ID,
    });
  } catch (err) {
    log.error("Failed to add {username} to party {partyId}", { err });
  }
}

// A tracked user transitioned out of ARAM: re-check the spectator API. A 404
// means the game is genuinely over (not just Discord going quiet), so claim
// the match and compute stats for everyone who was in it - exactly once.
export async function handleGameEnd(
  oldPresence: Presence,
  _: Presence,
  { users, stats, parties, riot, logger }: GameTrackingDeps,
): Promise<MatchResultSummary[] | undefined> {
  // Could come from previous presence?
  const partyId = oldPresence.activities[0]?.party?.id || MOCK_PARTY_ID;
  if (partyId) {
    const log = logger.child({ partyId });
    const players = await parties.getParty(partyId);
    const lastUpdated = players.updatedAt;
    log.info("Game ended for party {partyId}", {
      lastUpdated,
      players,
      usedMockPartyId: partyId === MOCK_PARTY_ID,
    });
    // Obtain the values which is the Riot puuid
    const playerPuuids = Object.entries(players)
      .filter(([key]) => key !== "updatedAt")
      .map(([_, value]) => value);

    // Only require one user id to find the match
    const firstTry = playerPuuids[0];
    log.debug("Asking the spectator API whether {puuid} is still in game", {
      puuid: firstTry,
    });
    const gameLive = await withRetry(() => riot.isInGame(firstTry), {
      onRetry: (err, delayMs, attempt) =>
        log.warn("Spectator check {attempt} failed, retrying in {delayMs}ms", {
          attempt,
          delayMs,
          err,
        }),
    });
    log.info("Spectator API says the game is {state}", {
      state: gameLive ? "still live" : "over",
      gameLive,
    });

    // startTime is in seconds, lastUpdated is in ms
    const startTime = Number(Number(lastUpdated) / 1000);
    const latestMatchId = await riot.getMatchIds(firstTry, 1, startTime);
    log.info("Match id lookup returned {matchIds}", {
      matchIds: latestMatchId,
      // NaN (logged as null) means lastUpdated couldn't be read as a number,
      // so the lookup wasn't limited to games after the lobby was joined.
      startTime,
    });

    // Only works for official ARAM games - not customs
    if (!latestMatchId || latestMatchId.length === 0) {
      log.warn("No match id found for the latest game");
      return;
    }

    const matchId = latestMatchId[0];
    // Claimed before fetching, so the other party members' game-end events
    // don't each spend Riot calls on the same match.
    if (!(await parties.claimMatch(matchId))) {
      log.info("Match {matchId} is already being handled", { matchId });
      return;
    }

    const matchTimeline = await riot.getTimeline(matchId);
    const matchData = await riot.getMatch(matchId);
    const results = analyseMatch(matchData, matchTimeline, playerPuuids);
    log.info("Analysed match {matchId} for {playerCount} tracked players", {
      matchId,
      playerCount: playerPuuids.length,
      results,
    });

    const usersByPuuid = await findUsers(results, users);
    await saveResults(matchId, results, usersByPuuid, stats, log);
    await postResults(
      oldPresence.guild,
      formatMatchResults(matchId, results, usersByPuuid),
      log,
    );
    return results;
  }
}

// The users rows for the analysed players, keyed by puuid. Every tracked
// player came from the users table, so a miss means they unlinked mid-game.
async function findUsers(
  results: MatchResultSummary[],
  users: GameTrackingDeps["users"],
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
  stats: GameTrackingDeps["stats"],
  log: Logger,
): Promise<void> {
  try {
    await Promise.all(
      results.map((r) => {
        const user = usersByPuuid.get(r.discordId ?? "");
        if (!user) {
          log.warn("No user found for {puuid}, not saving their stats", {
            matchId,
            puuid: r.discordId,
          });
          return;
        }
        return stats.saveMatchStats({
          userId: user.id,
          matchId,
          pentaKills: r.pentaKills,
          snowballsHit: r.snowballsHit,
          snowballsMissed: r.snowballsMissed,
          stolenPentas: r.stolenPentas.flatMap((s) => {
            const by = usersByPuuid.get(s.stolenBy);
            const from = usersByPuuid.get(s.stolenFrom);
            return by && from
              ? [
                  {
                    stolenBy: by.id,
                    stolenFrom: from.id,
                    timestamp: s.timestamp,
                  },
                ]
              : [];
          }),
        });
      }),
    );
    log.info("Saved stats for match {matchId}", { matchId });
  } catch (err) {
    log.error("Failed to save stats for match {matchId}", { matchId, err });
  }
}

// Posts in the server's system channel. Mentions are rendered but don't
// ping anyone - this goes out after every tracked game.
async function postResults(
  guild: Guild | null | undefined,
  content: string,
  log: Logger,
): Promise<void> {
  const channel = guild?.systemChannel;
  if (!channel) {
    log.warn("Server {guildId} has no system channel to post results in", {
      guildId: guild?.id,
    });
    return;
  }
  try {
    await channel.send({ content, allowedMentions: { parse: [] } });
    log.info("Posted results in #{channelName}", {
      guildId: guild.id,
      channelName: channel.name,
    });
  } catch (err) {
    log.error("Failed to post results in #{channelName}", {
      guildId: guild.id,
      channelName: channel.name,
      err,
    });
  }
}
