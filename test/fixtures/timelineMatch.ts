// Turns a raw Riot timeline fixture (example.ts, pentaAchieved.ts, ...) into
// Scenarios for the shared test harness.
//
// The fixtures are timelines only - no match-v5 response - so the match is
// derived from the timeline: kills/deaths/assists from CHAMPION_KILL, and
// largestMultiKill/pentaKills from Riot's own CHAMPION_SPECIAL_KILL events
// (independent of the code under test). Summoner spells and challenges
// aren't in a timeline, so snowball and poro stats are all 0.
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

  const puuidOf = (participantId: number): string =>
    raw.info.participants.find((p) => p.participantId === participantId)!.puuid;

  const match: RiotMatch = {
    info: {
      gameId: raw.info.gameId,
      participants: raw.info.participants.map(
        ({ participantId, puuid }): RiotParticipant => {
          const ownKills = kills.filter((e) => e.killerId === participantId);
          const multis = multiKills
            .filter((e) => e.killerId === participantId)
            .map((e) => e.multiKillLength ?? 0);
          return {
            puuid,
            participantId,
            teamId: participantId <= 5 ? 100 : 200,
            summonerName: `Player${participantId}`,
            kills: ownKills.length,
            deaths: kills.filter((e) => e.victimId === participantId).length,
            assists: kills.filter((e) =>
              e.assistingParticipantIds?.includes(participantId),
            ).length,
            summoner1Id: 0,
            summoner1Casts: 0,
            summoner2Id: 0,
            summoner2Casts: 0,
            pentaKills: multis.filter((n) => n === 5).length,
            largestMultiKill: Math.max(ownKills.length ? 1 : 0, ...multis),
            challenges: { poroExplosions: 0, snowballsHit: 0 },
          };
        },
      ),
    },
  };

  const participant = (id: number) =>
    match.info.participants.find((p) => p.participantId === id)!;

  const resultFor = (id: number, stolenPentas: Steal[] = []) => ({
    discordId: puuidOf(id),
    pentaKills: participant(id).pentaKills,
    largestMultiKill: participant(id).largestMultiKill,
    poroExplosions: 0,
    snowballsHit: 0,
    snowballsMissed: 0,
    stolenPentas,
  });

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
