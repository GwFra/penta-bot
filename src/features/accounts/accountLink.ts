import { HttpError } from "../../lib/http.ts";
import { RIOT_TAG_LINE, type RiotClient } from "../../riot/client.ts";
import type { UserRepo } from "./userRepo.ts";
import type { User } from "../../infra/db/schema.ts";

// Discord stopped returning League of Legends / Riot Games connections from
// GET /users/@me/connections on 10 Jul 2026, with no replacement
// (https://docs.discord.com/developers/change-log). So signing in with
// Discord only records who the member is, and they link their League
// account themselves by typing their game name (!link).

export interface DiscordIdentity {
  id: string;
  username: string;
}

export interface AccountLinkDeps {
  riot: Pick<RiotClient, "getAccountByRiotId">;
  users: Pick<UserRepo, "upsertUser" | "saveDiscordUser" | "getUserByPuuid">;
}

export type LinkResult =
  | { status: "linked"; user: User; riotId: string }
  // The name doesn't exist on EUW, or was typed with another tag.
  | { status: "not_found"; riotId: string }
  // Another Discord member has already linked this League account.
  | { status: "taken"; riotId: string };

// Records a member who signed in with Discord on the website. Doesn't need
// (or change) a linked League account.
export function registerDiscordUser(
  discordUser: DiscordIdentity,
  { users }: Pick<AccountLinkDeps, "users">,
): Promise<User> {
  return users.saveDiscordUser({
    discordId: discordUser.id,
    discordName: discordUser.username,
  });
}

// "Name" and "Name#EUW" both mean the EUW account Name. Any other tag isn't
// supported (the bot is EUW-only, see RIOT_TAG_LINE), so it's returned as
// null and the caller says so.
export function parseGameName(input: string): string | null {
  const trimmed = input.trim();
  const hash = trimmed.lastIndexOf("#");
  if (hash === -1) return trimmed || null;
  const tag = trimmed.slice(hash + 1);
  const name = trimmed.slice(0, hash).trim();
  return tag.toUpperCase() === RIOT_TAG_LINE && name ? name : null;
}

// Looks up a game name on EUW and links its PUUID to the Discord member,
// creating their users row if they haven't signed in on the website.
export async function linkRiotAccount(
  discordUser: DiscordIdentity,
  gameName: string,
  { riot, users }: AccountLinkDeps,
): Promise<LinkResult> {
  const riotId = `${gameName}#${RIOT_TAG_LINE}`;

  let puuid: string;
  try {
    ({ puuid } = await riot.getAccountByRiotId(gameName));
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) {
      return { status: "not_found", riotId };
    }
    throw err;
  }

  const owner = await users.getUserByPuuid(puuid);
  if (owner && owner.discordId !== discordUser.id) {
    return { status: "taken", riotId };
  }

  const user = await users.upsertUser({
    discordId: discordUser.id,
    discordName: discordUser.username,
    lolName: riotId,
    puuid,
  });
  return { status: "linked", user, riotId };
}
