import type { Db } from "../../infra/db/index.ts";
import { users, type User } from "../../infra/db/schema.ts";
import { eq } from "drizzle-orm";

interface UpsertUserInput {
  discordId: string;
  discordName: string;
  lolName?: string | null;
  puuid?: string | null;
}

export function createUserRepo(db: Db) {
  return {
    async upsertUser({
      discordId,
      discordName,
      lolName,
      puuid,
    }: UpsertUserInput): Promise<User> {
      const [user] = await db
        .insert(users)
        .values({
          discordId,
          discordName,
          lolName,
          puuid,
        })
        .onConflictDoUpdate({
          target: users.discordId,
          set: {
            discordName,
            lolName,
            puuid,
          },
        })
        .returning();
      return user;
    },

    // Saves a Discord user who signed in on the website, without touching
    // a League account they may already have linked with !link.
    async saveDiscordUser({
      discordId,
      discordName,
    }: Pick<UpsertUserInput, "discordId" | "discordName">): Promise<User> {
      const [user] = await db
        .insert(users)
        .values({ discordId, discordName })
        .onConflictDoUpdate({
          target: users.discordId,
          set: { discordName },
        })
        .returning();
      return user;
    },

    async getUserByDiscordId(discordId: string): Promise<User | null> {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.discordId, discordId));
      return user ?? null;
    },

    async getUserByDiscordUsername(username: string): Promise<User | null> {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.discordName, username));
      return user ?? null;
    },

    async getUserByPuuid(puuid: string): Promise<User | null> {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.puuid, puuid));
      return user ?? null;
    },
  };
}

export type UserRepo = ReturnType<typeof createUserRepo>;
