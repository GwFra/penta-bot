import type { RiotClient } from "../../riot/client.ts";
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
// resolves its summoner name to a Riot PUUID, and upserts the user into the
// DB. Returns the stored user, or null when they have no LoL account linked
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
    lolName: league.name,
    puuid,
  });
}
