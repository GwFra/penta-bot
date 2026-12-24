import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "../../src/infra/db/index.ts";
import * as schema from "../../src/infra/db/schema.ts";
import {
  createStatsRepo,
  type PlayerStats,
} from "../../src/features/pentas/statsRepo.ts";

type PgliteDb = ReturnType<typeof drizzle<typeof schema>>;

// The stats repo over an in-memory PGlite database. PGlite's driver has no
// db.batch (neon-http's one-transaction batch), so it's added here with an
// explicit BEGIN / COMMIT.
function repoOver(db: PgliteDb) {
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
  return createStatsRepo(db as unknown as Db);
}

// An in-memory Postgres with every migration in ./drizzle applied, behind
// the same Drizzle query builder the bot uses.
async function testDb() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  const repo = repoOver(db);
  const [alice, bob] = await db
    .insert(schema.users)
    .values([
      { discordId: "discord-alice", discordName: "alice" },
      { discordId: "discord-bob", discordName: "bob" },
    ])
    .returning();
  return { db, alice, bob, repo };
}

const count = async (
  db: PgliteDb,
  table:
    | typeof schema.matches
    | typeof schema.matchStats
    | typeof schema.stolenPentas,
) => (await db.select().from(table)).length;

const MATCH = {
  matchId: "EUW1_1",
  queueId: 450,
  gameStart: new Date("2026-10-02T18:05:00.000Z"),
  gameDurationS: 1080,
  patch: "15.24",
};

// A player's analysed stats (see analyseMatch), without puuid and steals.
const playerStats = (userId: number, overrides: Partial<PlayerStats> = {}) => ({
  userId,
  championId: 157,
  championName: "Yasuo",
  teamId: 100,
  win: true,
  kills: 12,
  deaths: 9,
  assists: 21,
  doubleKills: 3,
  tripleKills: 1,
  quadraKills: 0,
  pentaKills: 0,
  largestMultiKill: 3,
  largestKillingSpree: 6,
  poroExplosions: 2,
  snowballsHit: 3,
  snowballsMissed: 1,
  ...overrides,
});

describe("statsRepo.saveMatchStats", () => {
  it("saves a match once, however many times it's processed", async () => {
    const { db, alice, bob, repo } = await testDb();
    const input = {
      match: MATCH,
      players: [playerStats(alice.id), playerStats(bob.id, { teamId: 200 })],
      stolenPentas: [
        { stolenBy: alice.id, stolenFrom: bob.id, timestamp: 600_000 },
        { stolenBy: alice.id, stolenFrom: bob.id, timestamp: 900_000 },
      ],
    };

    await repo.saveMatchStats(input);
    await repo.saveMatchStats(input);

    expect(await count(db, schema.matches)).toBe(1);
    expect(await count(db, schema.matchStats)).toBe(2);
    expect(await count(db, schema.stolenPentas)).toBe(2);
    const [match] = await db.select().from(schema.matches);
    expect(match).toMatchObject(MATCH);
    expect(match.processedAt).not.toBeNull();
    const [aliceRow] = await db
      .select()
      .from(schema.matchStats)
      .where(eq(schema.matchStats.userId, alice.id));
    const { userId: _userId, ...stats } = playerStats(alice.id);
    expect(aliceRow).toMatchObject({ matchId: "EUW1_1", ...stats });
  });

  it("overwrites a reprocessed match's rows with the new values", async () => {
    const { db, alice, repo } = await testDb();
    await repo.saveMatchStats({
      match: MATCH,
      players: [playerStats(alice.id)],
      stolenPentas: [],
    });
    await repo.saveMatchStats({
      match: { ...MATCH, patch: "15.25" },
      players: [playerStats(alice.id, { kills: 13 })],
      stolenPentas: [],
    });

    const [match] = await db.select().from(schema.matches);
    expect(match.patch).toBe("15.25");
    const rows = await db.select().from(schema.matchStats);
    expect(rows).toHaveLength(1);
    expect(rows[0].kills).toBe(13);
  });

  it("saves nothing when any insert fails", async () => {
    const { db, alice, repo } = await testDb();
    await expect(
      repo.saveMatchStats({
        match: MATCH,
        players: [playerStats(alice.id, { pentaKills: 1 })],
        // No such user: the foreign key fails the last insert.
        stolenPentas: [{ stolenBy: alice.id, stolenFrom: 999, timestamp: 1 }],
      }),
    ).rejects.toThrow();

    expect(await count(db, schema.matches)).toBe(0);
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

// Runs the given migrations' SQL in journal order, the way drizzle's
// migrator does (one statement per breakpoint).
async function runMigrations(
  db: { execute: (query: ReturnType<typeof sql.raw>) => Promise<unknown> },
  from: number,
  to: number,
) {
  const journal = JSON.parse(
    readFileSync("drizzle/meta/_journal.json", "utf8"),
  ) as { entries: { idx: number; tag: string }[] };
  for (const { tag } of journal.entries.filter(
    (e) => e.idx >= from && e.idx <= to,
  )) {
    const statements = readFileSync(`drizzle/${tag}.sql`, "utf8")
      .split("--> statement-breakpoint")
      .filter((s) => s.trim());
    for (const statement of statements) await db.execute(sql.raw(statement));
  }
}

describe("0004-0006 matches migrations", () => {
  it("apply to a database with existing match_stats rows", async () => {
    const db = drizzle(new PGlite(), { schema });
    await runMigrations(db, 0, 3);
    // Raw SQL: the schema's match_stats now has columns these tables lack.
    for (const statement of [
      `INSERT INTO "users" ("discord_id", "discord_name")
        VALUES ('discord-alice', 'alice'), ('discord-bob', 'bob')`,
      `INSERT INTO "match_stats"
        ("user_id", "match_id", "penta_kills", "snowballs_hit", "snowballs_missed")
        VALUES (1, 'EUW1_1', 1, 4, 2), (2, 'EUW1_1', 0, 3, 5), (1, 'EUW1_2', 0, 0, 0)`,
      `INSERT INTO "stolen_pentas"
        ("match_id", "stolen_by", "stolen_from", "game_timestamp")
        VALUES ('EUW1_1', 2, 1, 600000)`,
    ]) {
      await db.execute(sql.raw(statement));
    }

    await runMigrations(db, 4, 6);

    // Old rows are kept as they were, with the new columns empty.
    const rows = await db
      .select()
      .from(schema.matchStats)
      .orderBy(schema.matchStats.id);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      userId: 1,
      matchId: "EUW1_1",
      pentaKills: 1,
      snowballsHit: 4,
      snowballsMissed: 2,
      kills: null,
      win: null,
      championName: null,
    });
    expect(await count(db, schema.stolenPentas)).toBe(1);

    // Each existing match got one placeholder row.
    const placeholders = await db
      .select()
      .from(schema.matches)
      .orderBy(schema.matches.matchId);
    expect(placeholders).toEqual([
      {
        matchId: "EUW1_1",
        queueId: null,
        gameStart: null,
        gameDurationS: null,
        patch: null,
        processedAt: null,
      },
      {
        matchId: "EUW1_2",
        queueId: null,
        gameStart: null,
        gameDurationS: null,
        patch: null,
        processedAt: null,
      },
    ]);

    // The foreign key is in force for new rows.
    await expect(
      db.execute(
        sql.raw(
          `INSERT INTO "match_stats" ("user_id", "match_id") VALUES (1, 'EUW1_3')`,
        ),
      ),
    ).rejects.toThrow();

    // Refetching a backfilled match fills in its placeholder and player rows.
    await repoOver(db).saveMatchStats({
      match: MATCH,
      players: [playerStats(1, { pentaKills: 1 })],
      stolenPentas: [{ stolenBy: 2, stolenFrom: 1, timestamp: 600_000 }],
    });
    const [filled] = await db
      .select()
      .from(schema.matches)
      .where(eq(schema.matches.matchId, "EUW1_1"));
    expect(filled).toMatchObject(MATCH);
    expect(filled.processedAt).not.toBeNull();
    const [aliceRow] = await db
      .select()
      .from(schema.matchStats)
      .where(eq(schema.matchStats.id, rows[0].id));
    expect(aliceRow).toMatchObject({ kills: 12, championName: "Yasuo" });
    expect(await count(db, schema.stolenPentas)).toBe(1);
  });
});
