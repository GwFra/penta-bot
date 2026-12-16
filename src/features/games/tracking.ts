// Turns Discord presence into party membership (see
// bot/events/presenceUpdate.ts). Presence only says who's playing ARAM and
// with which Discord party; when games start and end is left to the
// spectator API, in the party's game watcher (watcher.ts).
// - Any ARAM presence update -> handleEnterAram adds the player to their
//   party's hash in Redis and makes sure the party is being watched.
// - Leaving ARAM -> handleLeaveAram removes them. A game already in
//   progress is still tracked to the end.
//
// Discord only shows the League party id some of the time: it's there in
// the lobby but gone once champ select starts. So each player's party is
// remembered (partyStore's player:<discordId>) and a presence without a
// party id keeps them where they are, rather than splitting them off into
// a second party that watches the same games.
import type { Presence } from "discord.js";
import type { Logger } from "../../lib/logger.ts";
import type { UserRepo } from "../accounts/userRepo.ts";
import type { PartyStore } from "./partyStore.ts";
import type { GameWatchers } from "./watcher.ts";

export interface GameTrackingDeps {
  users: Pick<UserRepo, "getUserByDiscordId">;
  parties: Pick<
    PartyStore,
    "addPlayer" | "removePlayer" | "getPlayerParty" | "setPlayerParty"
  >;
  watchers: Pick<GameWatchers, "watch">;
  logger: Logger;
}

// True when the presence shows League of Legends with details starting
// "ARAM": plain ARAM is exactly "ARAM" and Mayhem is "ARAM: Mayhem".
// Presence only starts a watcher; the queue id the watcher checks
// (isAramQueue) decides which games count, so the looser match here can't
// track the wrong mode.
export const isInAram = (presence: Presence | null): boolean =>
  Boolean(
    presence?.activities?.some(
      (a) =>
        a.name === "League of Legends" &&
        a.details?.toUpperCase().startsWith("ARAM") === true,
    ),
  );

// The Discord party id on the League activity - not activities[0], which
// may be another app (Spotify, say). Undefined when Discord doesn't show one.
export const leaguePartyIdOf = (
  presence: Presence | null,
): string | undefined =>
  presence?.activities?.find((a) => a.name === "League of Legends")?.party
    ?.id ?? undefined;

// A player who has never shown a party id, such as one queueing alone, gets
// a party of their own.
export const soloPartyId = (discordId: string): string => `solo-${discordId}`;

export async function handleEnterAram(
  presence: Presence,
  { users, parties, watchers, logger }: GameTrackingDeps,
): Promise<void> {
  const discordId = presence.userId;
  // Every event below carries these, so a session can be followed in Seq
  // by filtering on partyId.
  let log = logger.child({ discordId, username: presence.user?.username });

  const user = await users.getUserByDiscordId(discordId);
  if (!user?.puuid) {
    log.debug("{username} is in ARAM but hasn't linked a League account");
    return;
  }

  try {
    const previous = await parties.getPlayerParty(discordId);
    // The party Discord shows wins; without one they stay where they are.
    const partyId =
      leaguePartyIdOf(presence) ?? previous ?? soloPartyId(discordId);
    log = log.child({ partyId });

    if (previous && previous !== partyId) {
      await parties.removePlayer(previous, discordId);
      log.info("{username} moved from party {previousPartyId} to {partyId}", {
        previousPartyId: previous,
      });
    }
    const joined = await parties.addPlayer(
      partyId,
      discordId,
      user.puuid,
      presence.guild?.id,
    );
    await parties.setPlayerParty(discordId, partyId);
    if (joined) {
      log.info("{username} joined party {partyId}", {
        puuid: user.puuid,
        solo: partyId === soloPartyId(discordId),
      });
    }
    // Long-running - not awaited. No-op if the party is already watched.
    void watchers.watch(partyId);
  } catch (err) {
    log.error("Failed to add {username} to their party", { err });
  }
}

export async function handleLeaveAram(
  presence: Presence,
  { parties, logger }: GameTrackingDeps,
): Promise<void> {
  const discordId = presence.userId;
  let log = logger.child({ discordId });
  try {
    // The remembered party first: the presence they're leaving from often
    // has no party id even when they were in one.
    const partyId =
      (await parties.getPlayerParty(discordId)) ??
      leaguePartyIdOf(presence) ??
      soloPartyId(discordId);
    log = log.child({ partyId });
    // The remembered party is kept (it expires on its own): Discord drops
    // the ARAM status after every game and shows it again, without a party
    // id, a few seconds later - they should come back to the same party.
    const wasInParty = await parties.removePlayer(partyId, discordId);
    if (wasInParty) {
      log.info("{discordId} left party {partyId}");
    } else {
      log.debug("{discordId} left ARAM but wasn't in party {partyId}");
    }
  } catch (err) {
    log.error("Failed to remove {discordId} from their party", { err });
  }
}
