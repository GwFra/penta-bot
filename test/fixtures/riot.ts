// Builders for synthetic match-v5 / timeline payloads. They fill in a full
// 10-player ARAM (participants 1-5 on team 100, 6-10 on team 200) so a
// scenario only has to spell out the players and kills it cares about.
import type {
  RiotChallenges,
  RiotMatch,
  RiotMatchTimeline,
  RiotParticipant,
  RiotTimelineEvent,
} from "../../src/riot/types.ts";

export const SNOWBALL = 32;
export const FLASH = 4;

// Tracked players get readable PUUIDs; everyone else is "puuid-p<id>".
export const PUUID = {
  alice: "puuid-alice",
  bob: "puuid-bob",
  carol: "puuid-carol",
  dave: "puuid-dave",
  ghost: "puuid-ghost", // in a Redis party but never in the match
} as const;

const FRAME_MS = 60_000;

// When every synthetic match starts: 2026-10-02T18:05:00Z.
const GAME_START = Date.UTC(2026, 9, 2, 18, 5);

export type ParticipantOverrides = Omit<
  Partial<RiotParticipant>,
  "challenges"
> & { challenges?: Partial<RiotChallenges> };

export const seconds = (s: number): number => s * 1000;

// Champion defaults differ per participant, so a mix-up between players
// shows in the results.
export function makeParticipant(
  participantId: number,
  overrides: ParticipantOverrides = {},
): RiotParticipant {
  const teamId = participantId <= 5 ? 100 : 200;
  return {
    puuid: `puuid-p${participantId}`,
    participantId,
    teamId,
    summonerName: `Player${participantId}`,
    championId: participantId,
    championName: `Champion${participantId}`,
    win: teamId === 100,
    kills: 0,
    deaths: 0,
    assists: 0,
    summoner1Id: FLASH,
    summoner1Casts: 0,
    summoner2Id: 14, // Ignite
    summoner2Casts: 0,
    doubleKills: 0,
    tripleKills: 0,
    quadraKills: 0,
    pentaKills: 0,
    largestMultiKill: 0,
    largestKillingSpree: 0,
    ...overrides,
    challenges: {
      poroExplosions: 0,
      snowballsHit: 0,
      ...overrides.challenges,
    },
  };
}

// overrides is keyed by participantId (1-10).
export function makeMatch(
  overrides: Record<number, ParticipantOverrides> = {},
): RiotMatch {
  return {
    info: {
      gameMode: "ARAM",
      queueId: 450,
      gameStartTimestamp: GAME_START,
      gameDuration: 1080,
      gameVersion: "15.24.734.7485",
      participants: Array.from({ length: 10 }, (_, i) =>
        makeParticipant(i + 1, overrides[i + 1]),
      ),
    },
  };
}

export const kill = (
  killerId: number,
  timestamp: number,
  victimId = killerId <= 5 ? 6 : 1,
): RiotTimelineEvent => ({
  type: "CHAMPION_KILL",
  killerId,
  victimId,
  timestamp,
});

// Non-kill events that also carry a killerId - updates.ts must ignore them.
export const turret = (killerId: number, timestamp: number) => ({
  type: "BUILDING_KILL",
  killerId,
  timestamp,
});

export const itemPurchase = (participantId: number, timestamp: number) => ({
  type: "ITEM_PURCHASED",
  participantId,
  timestamp,
});

// Buckets events into 60s frames the way Riot does, in timestamp order.
// The timeline's participant list is taken from `match` so the two agree.
export function makeTimeline(
  match: RiotMatch,
  events: Array<RiotTimelineEvent | Record<string, unknown>>,
): RiotMatchTimeline {
  const sorted = [...events].sort(
    (a, b) => (a.timestamp as number) - (b.timestamp as number),
  ) as RiotTimelineEvent[];
  const lastFrame = Math.floor(
    ((sorted.at(-1)?.timestamp as number | undefined) ?? 0) / FRAME_MS,
  );

  return {
    info: {
      frames: Array.from({ length: lastFrame + 1 }, (_, i) => ({
        timestamp: i * FRAME_MS,
        events: sorted.filter((e) => Math.floor(e.timestamp / FRAME_MS) === i),
      })),
      participants: match.info.participants.map(({ participantId, puuid }) => ({
        participantId,
        puuid,
      })),
    },
  };
}

// `count` kills by `killerId` starting at `start`, `gapMs` apart.
export const killStreak = (
  killerId: number,
  start: number,
  count: number,
  gapMs = seconds(3),
): RiotTimelineEvent[] =>
  Array.from({ length: count }, (_, i) =>
    kill(killerId, start + i * gapMs, (killerId <= 5 ? 6 : 1) + i),
  );
