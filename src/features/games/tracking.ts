// Automatic game tracking, driven by Discord presence updates (see
// bot/events/presenceUpdate.ts):
// 1. A tracked user enters an ARAM lobby -> handleGameStart adds them to
//    their Discord party's hash in Redis.
// 2. They leave the game -> handleGameEnd confirms the game is over, finds
//    the match, and analyses it for everyone in the party.
import type { Presence } from "discord.js";
import { withRetry } from "../../lib/retry.ts";
import type { RiotClient } from "../../riot/client.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import { analyseMatch, type MatchResultSummary } from "../pentas/analysis.ts";
import type { PartyStore } from "./partyStore.ts";

export const MOCK_PARTY_ID = "EXAMPLE_PARTY_ID";

export interface GameTrackingDeps {
  users: Pick<UserRepo, "getUserByDiscordId">;
  parties: PartyStore;
  riot: RiotClient;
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
  { users, parties }: GameTrackingDeps,
): Promise<void> {
  const user = await users.getUserByDiscordId(presence.userId);

  // Potentially ignore this if party.id is undefined
  // Might also need to include the data from the party to see if specific member exist and remove them if the state changes
  const partyId = presence.activities[0].party?.id || MOCK_PARTY_ID;
  if (!user?.puuid || !partyId) {
    console.log(
      `${presence.user?.username} entered ARAM but isn't tracked yet`,
    );
    return;
  }

  try {
    // TODO: Needs to handle people leaving lobby's but this can come later
    // Potential overwrite existing hash when state changes based on party id and the data it gives back to display
    // Party id should remain once the game ends and people are in the lobby
    // Might change state between ending and being in a lobby - will have to test
    await parties.addPlayer(partyId, presence.userId, user.puuid);
    console.log(`${presence.user?.username} entered a lobby`);
  } catch (err) {
    console.error(
      `Failed to confirm active game for ${presence.user?.username}`,
      err,
    );
  }
}

// A tracked user transitioned out of ARAM: re-check the spectator API. A 404
// means the game is genuinely over (not just Discord going quiet), so claim
// the match and compute stats for everyone who was in it - exactly once.
export async function handleGameEnd(
  oldPresence: Presence,
  _: Presence,
  { parties, riot }: GameTrackingDeps,
): Promise<MatchResultSummary[] | undefined> {
  // Could come from previous presence?
  const partyId = oldPresence.activities[0]?.party?.id || MOCK_PARTY_ID;
  if (partyId) {
    const players = await parties.getParty(partyId);
    const lastUpdated = players.updatedAt;
    console.log(
      `Game ended for party ${partyId} (last updated ${lastUpdated})`,
    );
    // Obtain the values which is the Riot puuid
    const playerPuuids = Object.entries(players)
      .filter(([key]) => key !== "updatedAt")
      .map(([_, value]) => value);

    // Only require one user id to find the match
    const firstTry = playerPuuids[0];
    await withRetry(() => riot.isInGame(firstTry));
    // startTime is in seconds, lastUpdated is in ms
    const latestMatchId = await riot.getMatchIds(
      firstTry,
      1,
      Number(Number(lastUpdated) / 1000),
    );

    // Only works for official ARAM games - not customs
    if (!latestMatchId || latestMatchId.length === 0) {
      console.log("No match id found for the latest game");
      return;
    }

    console.log(latestMatchId);
    const matchTimeline = await riot.getTimeline(latestMatchId[0]);
    const matchData = await riot.getMatch(latestMatchId[0]);
    return analyseMatch(matchData, matchTimeline, playerPuuids);
  }
}
