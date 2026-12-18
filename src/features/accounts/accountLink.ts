import { RIOT_TAG_LINE, type RiotClient } from "../../riot/client.ts";
import type { UserRepo } from "./userRepo.ts";
import type { User } from "../../infra/db/schema.ts";

// https://discord.com/developers/docs/resources/user#connection-object
export interface DiscordConnection {
  type: string;
  name: string;
  id: string;
  verified: boolean;
}

export interface DiscordIdentity {
  id: string;
  username: string;
}

export interface AccountLinkDeps {
  riot: Pick<RiotClient, "getAccountByRiotId">;
  users: Pick<UserRepo, "upsertUser">;
}

const LEAGUE_CONNECTION_TYPE = "leagueoflegends";

// Looks for a League of Legends connection on the user's Discord account,
// resolves its name to a Riot PUUID (always on the EUW tag - see
// RIOT_TAG_LINE), and upserts the user into the DB with their full Riot ID.
// Returns the stored user, or null when they have no LoL account linked
// (nothing to track yet).
export async function linkLeagueAccount(
  discordUser: DiscordIdentity,
  connections: DiscordConnection[],
  { riot, users }: AccountLinkDeps,
): Promise<User | null> {
  const league = connections.find((c) => c.type === LEAGUE_CONNECTION_TYPE);
  if (!league) return null;

  const { puuid } = await riot.getAccountByRiotId(league.name);

  return users.upsertUser({
    discordId: discordUser.id,
    discordName: discordUser.username,
    // The full Riot ID (Name#EUW): Riot policy is to show Riot IDs, not
    // summoner names.
    lolName: `${league.name}#${RIOT_TAG_LINE}`,
    puuid,
  });
}
