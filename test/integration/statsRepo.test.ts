import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "../../src/infra/db/index.ts";
import * as schema from "../../src/infra/db/schema.ts";
import { createStatsRepo } from "../../src/features/pentas/statsRepo.ts";

// An in-memory Postgres with every migration in ./drizzle applied, behind
// the same Drizzle query builder the bot uses. PGlite's driver has no
// db.batch (neon-http's one-transaction batch), so it's added here with an
// explicit BEGIN / COMMIT.
async function testDb() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  const batch = async (queries: readonly PromiseLike<unknown>[]) => {
    await db.execute(sql`begin`);
    try {
      const results = [];
      for (const q of queries) results.push(await q);
      await db.execute(sql`commit`);
      return results;
    } catch (err) {
      await db.execute(sql`rollback`);
      throw err;
    }
  };
  Object.assign(db, { batch });
  const [alice, bob] = await db
    .insert(schema.users)
    .values([
      { discordId: "discord-alice", discordName: "alice" },
      { discordId: "discord-bob", discordName: "bob" },
    ])
    .returning();
  return { db, alice, bob, repo: createStatsRepo(db as unknown as Db) };
}

const count = async (
  db: Awaited<ReturnType<typeof testDb>>["db"],
  table: typeof schema.matchStats | typeof schema.stolenPentas,
) => (await db.select().from(table)).length;

describe("statsRepo.saveMatchStats", () => {
  it("saves a match once, however many times it's processed", async () => {
    const { db, alice, bob, repo } = await testDb();
    const input = {
      userId: bob.id,
      matchId: "EUW1_1",
      pentaKills: 0,
      snowballsHit: 3,
      snowballsMissed: 1,
      stolenPentas: [
        { stolenBy: alice.id, stolenFrom: bob.id, timestamp: 600_000 },
        { stolenBy: alice.id, stolenFrom: bob.id, timestamp: 900_000 },
      ],
    };

    await repo.saveMatchStats(input);
    await repo.saveMatchStats(input);

    expect(await count(db, schema.matchStats)).toBe(1);
    expect(await count(db, schema.stolenPentas)).toBe(2);
  });

  it("saves neither table when the steals insert fails", async () => {
    const { db, alice, repo } = await testDb();
    await expect(
      repo.saveMatchStats({
        userId: alice.id,
        matchId: "EUW1_1",
        pentaKills: 1,
        snowballsHit: 0,
        snowballsMissed: 0,
        // No such user: the foreign key fails the second insert.
        stolenPentas: [{ stolenBy: alice.id, stolenFrom: 999, timestamp: 1 }],
      }),
    ).rejects.toThrow();

    expect(await count(db, schema.matchStats)).toBe(0);
    expect(await count(db, schema.stolenPentas)).toBe(0);
  });
});

describe("0001_dedupe_stolen_pentas migration", () => {
  it("keeps the lowest id of each duplicate steal", async () => {
    const { db, alice, bob } = await testDb();
    // Back to the table as it was before the unique constraint.
    await db.execute(
      sql.raw(
        `ALTER TABLE "stolen_pentas" DROP CONSTRAINT "stolen_pentas_match_id_stolen_by_stolen_from_game_timestamp_unique"`,
      ),
    );
    const steal = {
      matchId: "EUW1_1",
      stolenBy: alice.id,
      stolenFrom: bob.id,
      gameTimestamp: 600_000,
    };
    const rows = await db
      .insert(schema.stolenPentas)
      .values([steal, steal, { ...steal, gameTimestamp: 900_000 }, steal])
      .returning();

    await db.execute(
      sql.raw(readFileSync("drizzle/0001_dedupe_stolen_pentas.sql", "utf8")),
    );

    const left = await db
      .select({ id: schema.stolenPentas.id })
      .from(schema.stolenPentas)
      .orderBy(schema.stolenPentas.id);
    expect(left.map((r) => r.id)).toEqual([rows[0].id, rows[2].id]);
  });
});
