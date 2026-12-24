// Turns a raw Riot timeline fixture (example.ts, pentaAchieved.ts, ...) into
// Scenarios for the shared test harness.
//
// The fixtures are timelines only - no match-v5 response - so the match is
// derived from the timeline (independent of the code under test):
// - kills/deaths/assists from CHAMPION_KILL;
// - largestMultiKill and double/triple/quadra/pentaKills from Riot's own
//   KILL_MULTI events (a penta logs one each at 2, 3, 4 and 5);
// - win from GAME_END's winningTeam, gameDuration from its timestamp and
//   gameStartTimestamp from the first event's realTimestamp.
// Summoner spells, challenges, champion, killing spree and game version aren't in a timeline: snowball and poro stats are 0, and the rest
// get the stand-ins below.
//
// "Stolen" in these scenarios means: after a quad, the next kill by anyone
// on the quad player's team within 30s was a teammate's, not their own.
import type {
  RiotMatch,
  RiotMatchTimeline,
  RiotParticipant,
} from "../../src/riot/types.ts";
import type { MatchResultSummary } from "../../src/features/pentas/analysis.ts";
import type { Scenario } from "./scenarios.ts";

interface RawEvent {
  type: string;
  timestamp: number;
  realTimestamp?: number;
  winningTeam?: number;
  killerId?: number;
  victimId?: number;
  assistingParticipantIds?: number[];
  killType?: string;
  multiKillLength?: number;
}

interface RawTimeline {
  metadata: { matchId: string };
  info: {
    gameId: number;
    frames: Array<{ events: unknown[] }>;
    participants: Array<{ participantId: number; puuid: string }>;
  };
}

type Steal = MatchResultSummary["stolenPentas"][number];

// Stand-ins for what a timeline doesn't carry.
export const STAND_IN = {
  championName: (participantId: number) => `Champion${participantId}`,
  largestKillingSpree: 0,
  gameVersion: "0.0.0.0",
};

export interface ScenarioSpec {
  name: string;
  description: string;
  knownBug?: string;
  tracked: number[]; // participantIds in the Discord party
  steals?: Record<number, Steal[]>; // keyed by the quad player's participantId
}

export function fromTimeline(raw: RawTimeline) {
  const matchId = raw.metadata.matchId;
  // Raw timelines carry events without killerId (PAUSE_END, LEVEL_UP...),
  // which RiotTimelineEvent doesn't allow for - hence the cast.
  const timeline = raw as unknown as RiotMatchTimeline;

  const events = raw.info.frames.flatMap((f) => f.events as RawEvent[]);
  const kills = events.filter((e) => e.type === "CHAMPION_KILL");
  const multiKills = events.filter(
    (e) => e.type === "CHAMPION_SPECIAL_KILL" && e.killType === "KILL_MULTI",
  );

  const gameEnd = events.find((e) => e.type === "GAME_END")!;

  const puuidOf = (participantId: number): string =>
    raw.info.participants.find((p) => p.participantId === participantId)!.puuid;

  const match: RiotMatch = {
    info: {
      gameId: raw.info.gameId,
      gameStartTimestamp: events[0].realTimestamp!,
      gameDuration: Math.floor(gameEnd.timestamp / 1000),
      gameVersion: STAND_IN.gameVersion,
      participants: raw.info.participants.map(
        ({ participantId, puuid }): RiotParticipant => {
          const ownKills = kills.filter((e) => e.killerId === participantId);
          const multis = multiKills
            .filter((e) => e.killerId === participantId)
            .map((e) => e.multiKillLength ?? 0);
          const multisOf = (n: number) => multis.filter((m) => m === n).length;
          const teamId = participantId <= 5 ? 100 : 200;
          return {
            puuid,
            participantId,
            teamId,
            summonerName: `Player${participantId}`,
            championId: participantId,
            championName: STAND_IN.championName(participantId),
            win: gameEnd.winningTeam === teamId,
            kills: ownKills.length,
            deaths: kills.filter((e) => e.victimId === participantId).length,
            assists: kills.filter((e) =>
              e.assistingParticipantIds?.includes(participantId),
            ).length,
            summoner1Id: 0,
            summoner1Casts: 0,
            summoner2Id: 0,
            summoner2Casts: 0,
            doubleKills: multisOf(2),
            tripleKills: multisOf(3),
            quadraKills: multisOf(4),
            pentaKills: multisOf(5),
            largestMultiKill: Math.max(ownKills.length ? 1 : 0, ...multis),
            largestKillingSpree: STAND_IN.largestKillingSpree,
            challenges: { poroExplosions: 0, snowballsHit: 0 },
          };
        },
      ),
    },
  };

  const participant = (id: number) =>
    match.info.participants.find((p) => p.participantId === id)!;

  const resultFor = (
    id: number,
    stolenPentas: Steal[] = [],
  ): MatchResultSummary => {
    const p = participant(id);
    return {
      puuid: puuidOf(id),
      championId: p.championId,
      championName: p.championName,
      teamId: p.teamId,
      win: p.win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      doubleKills: p.doubleKills,
      tripleKills: p.tripleKills,
      quadraKills: p.quadraKills,
      pentaKills: p.pentaKills,
      largestMultiKill: p.largestMultiKill,
      largestKillingSpree: p.largestKillingSpree,
      poroExplosions: 0,
      snowballsHit: 0,
      snowballsMissed: 0,
      stolenPentas,
    };
  };

  const steal = (by: number, from: number, timestamp: number): Steal => ({
    stolenBy: puuidOf(by),
    stolenFrom: puuidOf(from),
    timestamp,
  });

  const scenario = (spec: ScenarioSpec): Scenario => ({
    name: `[${matchId}] ${spec.name}`,
    description: spec.description,
    knownBug: spec.knownBug,
    matchId,
    match,
    timeline,
    trackedPuuids: spec.tracked.map(puuidOf),
    expected: spec.tracked.map((id) => resultFor(id, spec.steals?.[id])),
  });

  return { matchId, match, timeline, puuidOf, steal, scenario };
}
