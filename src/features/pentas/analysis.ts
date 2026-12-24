import type {
  RiotMatch,
  RiotMatchTimeline,
  RiotTimelineEvent,
  RiotParticipant,
} from "../../riot/types.ts";

// Process should be as follows
// 1. Detects a game has finished with x number of users in discord (2 or more)
// 2. determines if multikill of 4 or over occured
// 4. if YES, determine if penta was stolen
// 5. gather info for all players and if penta was done against team of 2 or more
// 6. respond in discord + update DB with information

const SNOWBALL_SPELL_ID = 32;
const MULTI_KILL_WINDOW_MS = 10000;
const PENTA_KILL_WINDOW_MS = 30000;

interface StolenPentaEvent {
  stolenBy: string;
  stolenFrom: string;
  timestamp: number;
}

export interface MatchResultSummary {
  puuid: string;
  championId: number;
  championName: string;
  teamId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  largestMultiKill: number;
  largestKillingSpree: number;
  poroExplosions: number;
  snowballsHit: number;
  snowballsMissed: number;
  stolenPentas: StolenPentaEvent[];
}

// The match-level facts saved alongside each player's stats (one matches
// row per match).
export interface MatchSummary {
  matchId: string;
  queueId: number | null;
  gameStart: Date;
  gameDurationS: number;
  patch: string;
}

// "15.24.734.7485" -> "15.24".
export const patchOf = (gameVersion: string): string =>
  gameVersion.split(".").slice(0, 2).join(".");

export function summariseMatch(
  matchId: string,
  matchData: RiotMatch,
): MatchSummary {
  const { queueId, gameStartTimestamp, gameDuration, gameVersion } =
    matchData.info;
  return {
    matchId,
    queueId: queueId ?? null,
    gameStart: new Date(gameStartTimestamp),
    gameDurationS: gameDuration,
    patch: patchOf(gameVersion),
  };
}

// Pure analysis of a finished match: given its match-v5 data and timeline
// and the PUUIDs of the tracked users who were in it, computes each one's
// stats: champion, result, K/D/A, multikills, snowballs and stolen pentas. Fetching (and saving)
// is the caller's job - see features/games/tracking.ts.
export function analyseMatch(
  matchData: RiotMatch,
  matchTimeline: RiotMatchTimeline,
  trackedUsers: string[],
): MatchResultSummary[] {
  const { participants } = matchData.info;
  // A party member can be missing from the match (e.g. they dodged or left
  // before it started) - skip them rather than failing the whole analysis.
  const trackedPlayers = trackedUsers
    .map((puuid) => participants.find((p) => p.puuid === puuid))
    .filter((p): p is RiotParticipant => p !== undefined);

  return trackedPlayers.map((playerData) => {
    const {
      summoner1Id,
      summoner1Casts,
      summoner2Id,
      summoner2Casts,
      largestMultiKill,
      challenges: { poroExplosions, snowballsHit },
    } = playerData;

    const snowballCasts =
      summoner1Id === SNOWBALL_SPELL_ID
        ? summoner1Casts
        : summoner2Id === SNOWBALL_SPELL_ID
          ? summoner2Casts
          : 0;

    const snowballsMissed = Math.max(0, snowballCasts - snowballsHit);

    // stolen_pentas rows reference users.id, so a steal can only be
    // recorded when the player who stole it is also a tracked user.
    const stolenPentas: StolenPentaEvent[] =
      largestMultiKill >= 4
        ? findStolenPentas(matchTimeline, playerData, participants).filter(
            (steal) => trackedPlayers.some((t) => t.puuid === steal.stolenBy),
          )
        : [];

    // User DB call - wait wait wait
    //     await saveMatchStats({
    //   userId: user.id,
    //   matchId,
    //   pentaKills,
    //   snowballsHit,
    //   snowballsMissed,
    //   stolenPentas,
    // });

    return {
      puuid: playerData.puuid,
      championId: playerData.championId,
      championName: playerData.championName,
      teamId: playerData.teamId,
      win: playerData.win,
      kills: playerData.kills,
      deaths: playerData.deaths,
      assists: playerData.assists,
      doubleKills: playerData.doubleKills,
      tripleKills: playerData.tripleKills,
      quadraKills: playerData.quadraKills,
      pentaKills: playerData.pentaKills,
      largestMultiKill,
      largestKillingSpree: playerData.largestKillingSpree,
      poroExplosions,
      snowballsHit,
      snowballsMissed,
      stolenPentas,
    };
  });
}

function getKillEvents(timeline: RiotMatchTimeline): RiotTimelineEvent[] {
  return timeline.info.frames
    .flatMap((f) => f.events)
    .filter((e) => e.type === "CHAMPION_KILL");
}

interface MultiKillStreak {
  startedAt: number;
  endedAt: number;
  durationMs: number;
}

const findQuadKills = (
  {
    results,
    streak,
  }: {
    results: MultiKillStreak[];
    streak: number[];
  },
  ts: number,
): { results: MultiKillStreak[]; streak: number[] } => {
  const active =
    streak.length && ts - streak[streak.length - 1] <= MULTI_KILL_WINDOW_MS
      ? streak
      : [];
  const next = [...active, ts];
  return {
    streak: next,
    results:
      next.length === 4
        ? [
            ...results,
            {
              startedAt: next[0],
              endedAt: ts,
              durationMs: ts - next[0],
            },
          ]
        : results,
  };
};

/**
 * Loops over the timeline for the given player id (specific to the game), uses streaks array to track current
 * kill straks and clearing if there's one that doesn't reach 4/quad-kill
 *
 * @param timeline
 * @param participantId
 * @returns array of timestamps for when the quad-kill occured
 */
function findMultiKillTimestamps(
  timeline: RiotMatchTimeline,
  participantId: number,
): MultiKillStreak[] {
  const kills = getKillEvents(timeline)
    .filter((e) => e.killerId === participantId)
    .map((e) => e.timestamp);

  const { results } = kills.reduce<{
    results: MultiKillStreak[];
    streak: number[];
  }>(findQuadKills, { results: [], streak: [] });

  return results;
}

// Stolen pentas are found by first identifying a target's quad-kill streaks
// (via findMultiKillTimestamps), then looking at the first kill by anyone on
// the target's team within PENTA_KILL_WINDOW_MS of the streak ending. Enemy
// kills are ignored. If the target took that kill themselves, nothing was
// stolen; if a teammate (tracked or not) did, they took the penta.
function findStolenPentas(
  timeline: RiotMatchTimeline,
  target: RiotParticipant,
  participants: RiotParticipant[],
): StolenPentaEvent[] {
  const killEvents = getKillEvents(timeline);
  const quadKills = findMultiKillTimestamps(timeline, target.participantId);
  const team = participants.filter((p) => p.teamId === target.teamId);

  return quadKills.flatMap(({ endedAt }) => {
    const nextTeamKill = killEvents.find(
      (e) =>
        e.timestamp > endedAt &&
        e.timestamp <= endedAt + PENTA_KILL_WINDOW_MS &&
        team.some((p) => p.participantId === e.killerId),
    );
    if (!nextTeamKill || nextTeamKill.killerId === target.participantId) {
      return [];
    }

    const stolenBy = team.find(
      (p) => p.participantId === nextTeamKill.killerId,
    );
    return stolenBy
      ? [
          {
            stolenBy: stolenBy.puuid,
            stolenFrom: target.puuid,
            timestamp: nextTeamKill.timestamp,
          },
        ]
      : [];
  });
}
