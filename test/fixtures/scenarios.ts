// Named end-of-game scenarios for analyseMatch and the game watcher.
//
// Lineup used throughout (team 100 = participants 1-5, team 200 = 6-10):
//   alice = p1, bob = p2, carol = p3  (all team 100)
//   dave  = p7                        (team 200 - an enemy)
//
// `expected` is always the *correct* output. Scenarios with `knownBug` set
// describe behaviour the current code gets wrong; their tests are marked
// `it.fails` so they flip to failing (i.e. remind you) once the bug is fixed.
import type { MatchResultSummary } from "../../src/features/pentas/analysis.ts";
import type { RiotMatch, RiotMatchTimeline } from "../../src/riot/types.ts";
import {
  FLASH,
  PUUID,
  SNOWBALL,
  itemPurchase,
  kill,
  killStreak,
  makeMatch,
  makeTimeline,
  seconds,
  turret,
} from "./riot.ts";

export interface Scenario {
  name: string;
  description: string;
  matchId: string;
  trackedPuuids: string[];
  match: RiotMatch;
  timeline: RiotMatchTimeline;
  expected: MatchResultSummary[];
  knownBug?: string;
}

// A tracked player's expected result. Champion, team, win, K/D/A,
// multikill counts and killing spree are passed straight through from the player's match-v5 data, so they're read from `match`
// (playerStats spells them out); pentas, snowballs and steals are given.
const result = (
  match: RiotMatch,
  puuid: string,
  overrides: Partial<MatchResultSummary> = {},
): MatchResultSummary => {
  const p = match.info.participants.find((p) => p.puuid === puuid)!;
  return {
    puuid,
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
    pentaKills: 0,
    largestMultiKill: 0,
    largestKillingSpree: p.largestKillingSpree,
    poroExplosions: 0,
    snowballsHit: 0,
    snowballsMissed: 0,
    stolenPentas: [],
    ...overrides,
  };
};

// Alice's quad-kill streaks used by several scenarios: 4 kills, 3s apart.
const QUAD_START = seconds(300);
const QUAD_END = QUAD_START + seconds(9);

const quietGameMatch = makeMatch({
  1: {
    puuid: PUUID.alice,
    kills: 6,
    largestMultiKill: 2,
    summoner1Id: SNOWBALL,
    summoner1Casts: 12,
    challenges: { snowballsHit: 7, poroExplosions: 2 },
  },
  2: {
    puuid: PUUID.bob,
    kills: 3,
    largestMultiKill: 1,
    summoner1Id: FLASH,
    summoner1Casts: 4,
    summoner2Id: SNOWBALL,
    summoner2Casts: 5,
    challenges: { snowballsHit: 5, poroExplosions: 0 },
  },
});

export const quietGame: Scenario = {
  name: "quiet game",
  description:
    "Two tracked teammates, no multikills. Snowball on summoner1 for one, " +
    "summoner2 for the other. Timeline has non-kill noise.",
  matchId: "EUW1_7000000001",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: quietGameMatch,
  timeline: makeTimeline(quietGameMatch, [
    itemPurchase(1, seconds(5)),
    kill(1, seconds(95)),
    kill(1, seconds(100)), // double kill
    kill(2, seconds(150)),
    kill(7, seconds(160), 1),
    turret(1, seconds(400)),
  ]),
  expected: [
    result(quietGameMatch, PUUID.alice, {
      largestMultiKill: 2,
      poroExplosions: 2,
      snowballsHit: 7,
      snowballsMissed: 5,
    }),
    result(quietGameMatch, PUUID.bob, { largestMultiKill: 1, snowballsHit: 5 }),
  ],
};

const snowballEdgeCasesMatch = makeMatch({
  1: {
    puuid: PUUID.alice,
    summoner1Id: FLASH,
    summoner1Casts: 3,
    summoner2Casts: 2,
    challenges: { snowballsHit: 1 },
  },
  2: {
    puuid: PUUID.bob,
    summoner1Id: SNOWBALL,
    summoner1Casts: 2,
    challenges: { snowballsHit: 4 },
  },
});

export const snowballEdgeCases: Scenario = {
  name: "snowball edge cases",
  description:
    "Alice didn't take snowball (Flash/Ignite casts must not count as " +
    "misses). Bob's hits exceed their casts - missed is clamped to 0.",
  matchId: "EUW1_7000000002",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: snowballEdgeCasesMatch,
  timeline: makeTimeline(snowballEdgeCasesMatch, []),
  expected: [
    result(snowballEdgeCasesMatch, PUUID.alice, { snowballsHit: 1 }),
    result(snowballEdgeCasesMatch, PUUID.bob, { snowballsHit: 4 }),
  ],
};

const quadNoStealMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 4, largestMultiKill: 4 },
  2: { puuid: PUUID.bob, kills: 1, largestMultiKill: 1 },
});

export const quadNoSteal: Scenario = {
  name: "quad kill, nobody steals",
  description:
    "Alice's quad includes a gap of exactly 10s (still one streak). Bob " +
    "takes a turret inside the 30s window (not a champion kill) and a " +
    "champion 1ms after the window closes - neither is a steal.",
  matchId: "EUW1_7000000003",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: quadNoStealMatch,
  timeline: makeTimeline(quadNoStealMatch, [
    kill(1, seconds(120), 6),
    kill(1, seconds(123), 7),
    kill(1, seconds(133), 8), // exactly MULTI_KILL_WINDOW_MS after previous
    kill(1, seconds(136), 9),
    turret(2, seconds(140)),
    kill(2, seconds(136) + seconds(30) + 1, 10),
  ]),
  expected: [
    result(quadNoStealMatch, PUUID.alice, { largestMultiKill: 4 }),
    result(quadNoStealMatch, PUUID.bob, { largestMultiKill: 1 }),
  ],
};

const stolenPentaMatch = makeMatch({
  1: {
    puuid: PUUID.alice,
    kills: 4,
    largestMultiKill: 4,
    summoner2Id: SNOWBALL,
    summoner2Casts: 9,
    challenges: { snowballsHit: 3, poroExplosions: 1 },
  },
  2: { puuid: PUUID.bob, kills: 1, largestMultiKill: 1 },
});

export const stolenPenta: Scenario = {
  name: "penta stolen by tracked teammate",
  description:
    "Alice gets a quad, Bob takes the last kill exactly 30s later " +
    "(the window is inclusive).",
  matchId: "EUW1_7000000004",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: stolenPentaMatch,
  timeline: makeTimeline(stolenPentaMatch, [
    ...killStreak(1, QUAD_START, 4),
    kill(2, QUAD_END + seconds(30), 10),
  ]),
  expected: [
    result(stolenPentaMatch, PUUID.alice, {
      largestMultiKill: 4,
      poroExplosions: 1,
      snowballsHit: 3,
      snowballsMissed: 6,
      stolenPentas: [
        {
          stolenBy: PUUID.bob,
          stolenFrom: PUUID.alice,
          timestamp: QUAD_END + seconds(30),
        },
      ],
    }),
    result(stolenPentaMatch, PUUID.bob, { largestMultiKill: 1 }),
  ],
};

const stolenByUntrackedMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 4, largestMultiKill: 4 },
  2: { puuid: PUUID.bob },
  3: { puuid: PUUID.carol, kills: 1, largestMultiKill: 1 },
});

export const stolenByUntracked: Scenario = {
  name: "penta stolen by an untracked teammate",
  description:
    "Carol finishes Alice's penta but isn't tracked, so there's no " +
    "users.id to record the steal against - it's dropped.",
  matchId: "EUW1_7000000005",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: stolenByUntrackedMatch,
  timeline: makeTimeline(stolenByUntrackedMatch, [
    ...killStreak(1, QUAD_START, 4),
    kill(3, QUAD_END + seconds(5), 10),
  ]),
  expected: [
    result(stolenByUntrackedMatch, PUUID.alice, { largestMultiKill: 4 }),
    result(stolenByUntrackedMatch, PUUID.bob),
  ],
};

const twoQuadsBothStolenMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 14, largestMultiKill: 4 },
  2: { puuid: PUUID.bob, kills: 2, largestMultiKill: 1 },
});

export const twoQuadsBothStolen: Scenario = {
  name: "two separate quads, both stolen",
  description:
    "Alice has two quads in one game with a broken streak between them " +
    "(3 kills, a 10.001s gap, then 3 more - not a quad). Bob steals both.",
  matchId: "EUW1_7000000006",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: twoQuadsBothStolenMatch,
  timeline: makeTimeline(twoQuadsBothStolenMatch, [
    ...killStreak(1, seconds(60), 4), // quad #1 ends at 69s
    kill(2, seconds(74), 10),
    ...killStreak(1, seconds(200), 3), // 200, 203, 206
    ...killStreak(1, seconds(216) + 1, 3), // gap of 10.001s resets
    ...killStreak(1, seconds(400), 4), // quad #2 ends at 409s
    kill(2, seconds(420), 10),
  ]),
  expected: [
    result(twoQuadsBothStolenMatch, PUUID.alice, {
      largestMultiKill: 4,
      stolenPentas: [
        {
          stolenBy: PUUID.bob,
          stolenFrom: PUUID.alice,
          timestamp: seconds(74),
        },
        {
          stolenBy: PUUID.bob,
          stolenFrom: PUUID.alice,
          timestamp: seconds(420),
        },
      ],
    }),
    result(twoQuadsBothStolenMatch, PUUID.bob, { largestMultiKill: 1 }),
  ],
};

// --- Stolen-penta edge cases ----------------------------------------------

const realPentaMatch = makeMatch({
  1: {
    puuid: PUUID.alice,
    kills: 5,
    pentaKills: 1,
    largestMultiKill: 5,
    summoner1Id: SNOWBALL,
    summoner1Casts: 4,
    challenges: { snowballsHit: 4, poroExplosions: 3 },
  },
  2: { puuid: PUUID.bob },
});

export const realPenta: Scenario = {
  name: "alice gets a real penta",
  description:
    "Five kills in a row by Alice. Her 5th kill lands inside her own " +
    "steal window, but she took it herself - nothing was stolen.",
  matchId: "EUW1_7000000007",
  trackedPuuids: [PUUID.alice, PUUID.bob],
  match: realPentaMatch,
  timeline: makeTimeline(realPentaMatch, killStreak(1, seconds(500), 5)),
  expected: [
    result(realPentaMatch, PUUID.alice, {
      pentaKills: 1,
      largestMultiKill: 5,
      poroExplosions: 3,
      snowballsHit: 4,
    }),
    result(realPentaMatch, PUUID.bob),
  ],
};

const enemyTrackedKillMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 4, largestMultiKill: 4 },
  7: { puuid: PUUID.dave, kills: 1, largestMultiKill: 1 },
});

export const enemyTrackedKill: Scenario = {
  name: "tracked player on the enemy team gets a kill after the quad",
  description:
    "Alice and Dave queued separately and landed on opposite teams. Dave " +
    "kills Bob 6s after Alice's quad - that's not a stolen penta.",
  matchId: "EUW1_7000000008",
  trackedPuuids: [PUUID.alice, PUUID.dave],
  match: enemyTrackedKillMatch,
  timeline: makeTimeline(enemyTrackedKillMatch, [
    ...killStreak(1, QUAD_START, 4),
    kill(7, QUAD_END + seconds(6), 2),
  ]),
  expected: [
    result(enemyTrackedKillMatch, PUUID.alice, { largestMultiKill: 4 }),
    result(enemyTrackedKillMatch, PUUID.dave, { largestMultiKill: 1 }),
  ],
};

const doubleStealMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 4, largestMultiKill: 4 },
  2: { puuid: PUUID.bob, kills: 1, largestMultiKill: 1 },
  3: { puuid: PUUID.carol, kills: 1, largestMultiKill: 1 },
});

export const doubleSteal: Scenario = {
  name: "two teammates both kill inside one steal window",
  description:
    "After Alice's quad, Bob kills the last enemy, then Carol kills a " +
    "respawned enemy 12s later. One quad can only lose one penta.",
  matchId: "EUW1_7000000009",
  trackedPuuids: [PUUID.alice, PUUID.bob, PUUID.carol],
  match: doubleStealMatch,
  timeline: makeTimeline(doubleStealMatch, [
    ...killStreak(1, QUAD_START, 4),
    kill(2, QUAD_END + seconds(5), 10),
    kill(3, QUAD_END + seconds(17), 6),
  ]),
  expected: [
    result(doubleStealMatch, PUUID.alice, {
      largestMultiKill: 4,
      stolenPentas: [
        {
          stolenBy: PUUID.bob,
          stolenFrom: PUUID.alice,
          timestamp: QUAD_END + seconds(5),
        },
      ],
    }),
    result(doubleStealMatch, PUUID.bob, { largestMultiKill: 1 }),
    result(doubleStealMatch, PUUID.carol, { largestMultiKill: 1 }),
  ],
};

const trackedPlayerNotInMatchMatch = makeMatch({
  1: { puuid: PUUID.alice, kills: 2, largestMultiKill: 1 },
});

export const trackedPlayerNotInMatch: Scenario = {
  name: "a party member from Redis isn't in the match",
  description:
    "Ghost was in the Discord party hash but dodged / left before the " +
    "game. They should be skipped.",
  matchId: "EUW1_7000000010",
  trackedPuuids: [PUUID.alice, PUUID.ghost],
  match: trackedPlayerNotInMatchMatch,
  timeline: makeTimeline(trackedPlayerNotInMatchMatch, [kill(1, seconds(30))]),
  expected: [
    result(trackedPlayerNotInMatchMatch, PUUID.alice, { largestMultiKill: 1 }),
  ],
};

const playerStatsMatch = makeMatch({
  1: {
    puuid: PUUID.alice,
    championId: 157,
    championName: "Yasuo",
    win: false,
    kills: 12,
    deaths: 9,
    assists: 21,
    doubleKills: 3,
    tripleKills: 1,
    largestMultiKill: 3,
    largestKillingSpree: 6,
  },
  7: {
    puuid: PUUID.dave,
    championId: 25,
    championName: "Morgana",
    win: true,
    kills: 4,
    deaths: 5,
    assists: 30,
    largestMultiKill: 1,
    largestKillingSpree: 2,
  },
});

export const playerStats: Scenario = {
  name: "per-player match stats",
  description:
    "Alice (team 100) loses on Yasuo, Dave (team 200) wins on Morgana. " +
    "Every passed-through field is spelled out, to pin down which Riot " +
    "field each one comes from.",
  matchId: "EUW1_7000000011",
  trackedPuuids: [PUUID.alice, PUUID.dave],
  match: playerStatsMatch,
  timeline: makeTimeline(playerStatsMatch, [
    ...killStreak(1, seconds(200), 3),
    kill(7, seconds(400), 2),
  ]),
  expected: [
    {
      puuid: PUUID.alice,
      championId: 157,
      championName: "Yasuo",
      teamId: 100,
      win: false,
      kills: 12,
      deaths: 9,
      assists: 21,
      doubleKills: 3,
      tripleKills: 1,
      quadraKills: 0,
      pentaKills: 0,
      largestMultiKill: 3,
      largestKillingSpree: 6,
      poroExplosions: 0,
      snowballsHit: 0,
      snowballsMissed: 0,
      stolenPentas: [],
    },
    {
      puuid: PUUID.dave,
      championId: 25,
      championName: "Morgana",
      teamId: 200,
      win: true,
      kills: 4,
      deaths: 5,
      assists: 30,
      doubleKills: 0,
      tripleKills: 0,
      quadraKills: 0,
      pentaKills: 0,
      largestMultiKill: 1,
      largestKillingSpree: 2,
      poroExplosions: 0,
      snowballsHit: 0,
      snowballsMissed: 0,
      stolenPentas: [],
    },
  ],
};

export const scenarios: Scenario[] = [
  quietGame,
  snowballEdgeCases,
  quadNoSteal,
  stolenPenta,
  stolenByUntracked,
  twoQuadsBothStolen,
  realPenta,
  enemyTrackedKill,
  doubleSteal,
  trackedPlayerNotInMatch,
  playerStats,
];
