// Turns Discord presence into party membership (see
// bot/events/presenceUpdate.ts). Presence only says who's playing ARAM and
// with which Discord party; when games start and end is left to the
// spectator API, in the party's game watcher (watcher.ts).
// - Any ARAM presence update -> handleEnterAram adds the player to their
//   party's hash in Redis and makes sure the party is being watched.
// - Leaving ARAM -> handleLeaveAram removes them. A game already in
//   progress is still tracked to the end.
import type { Presence } from "discord.js";
import type { Logger } from "../../lib/logger.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import type { PartyStore } from "./partyStore.ts";
import type { GameWatchers } from "./watcher.ts";

export const MOCK_PARTY_ID = "EXAMPLE_PARTY_ID";

export interface GameTrackingDeps {
  users: Pick<UserRepo, "getUserByDiscordId">;
  parties: Pick<PartyStore, "addPlayer" | "removePlayer">;
  watchers: Pick<GameWatchers, "watch">;
  logger: Logger;
}

// True when the presence shows League of Legends with details "ARAM".
export const isInAram = (presence: Presence | null): boolean =>
  Boolean(
    presence?.activities?.some(
      (a) => a.name === "League of Legends" && a.details === "ARAM",
    ),
  );

const partyIdOf = (presence: Presence): string =>
  presence.activities[0]?.party?.id || MOCK_PARTY_ID;

export async function handleEnterAram(
  presence: Presence,
  { users, parties, watchers, logger }: GameTrackingDeps,
): Promise<void> {
  const partyId = partyIdOf(presence);
  // Every event below carries these, so a session can be followed in Seq
  // by filtering on partyId.
  const log = logger.child({
    partyId,
    discordId: presence.userId,
    username: presence.user?.username,
  });

  const user = await users.getUserByDiscordId(presence.userId);
  if (!user?.puuid) {
    log.debug("{username} is in ARAM but hasn't linked a League account");
    return;
  }

  try {
    const joined = await parties.addPlayer(
      partyId,
      presence.userId,
      user.puuid,
      presence.guild?.id,
    );
    if (joined) {
      log.info("{username} joined party {partyId}", {
        puuid: user.puuid,
        usedMockPartyId: partyId === MOCK_PARTY_ID,
      });
    }
    // Long-running - not awaited. No-op if the party is already watched.
    void watchers.watch(partyId);
  } catch (err) {
    log.error("Failed to add {username} to party {partyId}", { err });
  }
}

export async function handleLeaveAram(
  presence: Presence,
  { parties, logger }: GameTrackingDeps,
): Promise<void> {
  const partyId = partyIdOf(presence);
  const log = logger.child({ partyId, discordId: presence.userId });
  try {
    if (await parties.removePlayer(partyId, presence.userId)) {
      log.info("{discordId} left party {partyId}");
    } else {
      log.debug("{discordId} left ARAM but wasn't in party {partyId}");
    }
  } catch (err) {
    log.error("Failed to remove {discordId} from party {partyId}", { err });
  }
}
