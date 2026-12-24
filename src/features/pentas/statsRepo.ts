import type { Db } from "../../infra/db/index.ts";
import {
  users,
  matches,
  matchStats,
  stolenPentas as stolenPentasDB,
  type User,
} from "../../infra/db/schema.ts";
import { eq, getTableColumns, sql, sum, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { MatchResultSummary, MatchSummary } from "./analysis.ts";

interface StolenPenta {
  stolenBy: number;
  stolenFrom: number;
  timestamp: number;
}

// One tracked player's analysed stats, keyed by their users.id.
export type PlayerStats = Omit<MatchResultSummary, "puuid" | "stolenPentas"> & {
  userId: number;
};

interface SaveMatchStatsInput {
  match: MatchSummary;
  players: PlayerStats[];
  stolenPentas: StolenPenta[];
}

interface UserStats extends User {
  totalPentas: string | null;
  totalSnowballsHit: string | null;
  totalSnowballsMissed: string | null;
}

interface StolenPentaRecord {
  matchId: string;
  gameTimestamp: number;
  stolenFromName: string;
}

// An upsert's DO UPDATE SET: each column takes the value it would have
// been inserted with.
const excluded = <T extends Record<string, PgColumn>>(
  columns: T,
): Record<keyof T, SQL> =>
  Object.fromEntries(
    Object.entries(columns).map(([key, col]) => [
      key,
      sql`excluded.${sql.identifier(col.name)}`,
    ]),
  ) as Record<keyof T, SQL>;

// The match_stats columns a reprocessed match overwrites: everything but
// the row's identity and when it was first recorded.
const {
  id: _id,
  userId: _userId,
  matchId: _matchId,
  recordedAt: _recordedAt,
  ...playerStatColumns
} = getTableColumns(matchStats);

export function createStatsRepo(db: Db) {
  return {
    async saveMatchStats({
      match,
      players,
      stolenPentas,
    }: SaveMatchStatsInput): Promise<void> {
      const { matchId } = match;
      // The matches row goes first (match_stats references it). Reprocessing
      // a match - or refetching one backfilled by migration 0005 - updates
      // the match and player rows in place; steals already saved are
      // skipped. The neon-http driver has no interactive transactions;
      // db.batch runs everything as one, so a match is never half-saved.
      const queries: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
        db
          .insert(matches)
          .values(match)
          .onConflictDoUpdate({
            target: matches.matchId,
            set: {
              queueId: match.queueId,
              gameStart: match.gameStart,
              gameDurationS: match.gameDurationS,
              patch: match.patch,
              processedAt: sql`now()`,
            },
          }),
      ];

      if (players.length) {
        queries.push(
          db
            .insert(matchStats)
            .values(players.map((p) => ({ ...p, matchId })))
            .onConflictDoUpdate({
              target: [matchStats.userId, matchStats.matchId],
              set: excluded(playerStatColumns),
            }),
        );
      }

      if (stolenPentas.length) {
        queries.push(
          db
            .insert(stolenPentasDB)
            .values(
              stolenPentas.map(({ stolenBy, stolenFrom, timestamp }) => ({
                matchId,
                stolenBy,
                stolenFrom,
                gameTimestamp: timestamp,
              })),
            )
            .onConflictDoNothing(),
        );
      }

      await db.batch(queries);
    },

    async getUserStats(discordId: string): Promise<UserStats | null> {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.discordId, discordId));
      if (!user) return null;

      const [totals] = await db
        .select({
          totalPentas: sum(matchStats.pentaKills),
          totalSnowballsHit: sum(matchStats.snowballsHit),
          totalSnowballsMissed: sum(matchStats.snowballsMissed),
        })
        .from(matchStats)
        .where(eq(matchStats.userId, user.id));

      return { ...user, ...totals };
    },

    async getStolenPentaStats(discordId: string): Promise<StolenPentaRecord[]> {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.discordId, discordId));
      if (!user) return [];

      return db
        .select({
          matchId: stolenPentasDB.matchId,
          gameTimestamp: stolenPentasDB.gameTimestamp,
          stolenFromName: users.discordName,
        })
        .from(stolenPentasDB)
        .innerJoin(users, eq(users.id, stolenPentasDB.stolenFrom))
        .where(eq(stolenPentasDB.stolenBy, user.id));
    },

    async getServerTotalPentas(): Promise<number> {
      const [result] = await db
        .select({
          total: sum(matchStats.pentaKills),
        })
        .from(matchStats);
      return Number(result.total ?? 0);
    },
  };
}

export type StatsRepo = ReturnType<typeof createStatsRepo>;
