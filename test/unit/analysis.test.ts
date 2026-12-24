import {
  analyseMatch,
  patchOf,
  summariseMatch,
} from "../../src/features/pentas/analysis.ts";
import { scenarios, quietGame } from "../fixtures/scenarios.ts";
import { exampleMatch, exampleTimeline } from "../fixtures/exampleScenarios.ts";
import { pentaAchieved } from "../fixtures/pentaScenarios.ts";

describe("analyseMatch", () => {
  for (const scenario of scenarios) {
    const test = scenario.knownBug ? it.fails : it;
    const label = scenario.knownBug
      ? `${scenario.name} [known bug: ${scenario.knownBug}]`
      : scenario.name;

    test(label, () => {
      expect(
        analyseMatch(scenario.match, scenario.timeline, scenario.trackedPuuids),
      ).toEqual(scenario.expected);
    });
  }
});

// The real-timeline fixtures' match is derived from the timeline (see
// timelineMatch.ts). These pin the per-player fields to literal values, so
// a slip in either the derivation or analyseMatch's mapping shows up.
describe("analyseMatch per-player stats on real timelines", () => {
  const puuidOf = (id: number) =>
    exampleMatch.info.participants.find((p) => p.participantId === id)!.puuid;

  it("EUW1_7228304229: both quad players, on opposite teams", () => {
    const [p2, p8] = analyseMatch(exampleMatch, exampleTimeline, [
      puuidOf(2),
      puuidOf(8),
    ]);

    expect(p2).toMatchObject({
      puuid: puuidOf(2),
      teamId: 100,
      win: true,
      kills: 15,
      deaths: 20,
      assists: 21,
      doubleKills: 3,
      tripleKills: 1,
      quadraKills: 1,
      pentaKills: 0,
      largestMultiKill: 4,
    });
    expect(p8).toMatchObject({
      puuid: puuidOf(8),
      teamId: 200,
      win: false,
      kills: 22,
      deaths: 13,
      assists: 31,
      doubleKills: 3,
      tripleKills: 1,
      quadraKills: 1,
      pentaKills: 0,
      largestMultiKill: 4,
    });
  });

  it("EUW1_7231050117: a penta counts as a double, triple and quadra too", () => {
    const [katarina] = analyseMatch(
      pentaAchieved.match,
      pentaAchieved.timeline,
      [pentaAchieved.puuidOf(3)],
    );

    expect(katarina).toMatchObject({
      teamId: 100,
      win: true,
      kills: 6,
      deaths: 1,
      assists: 1,
      doubleKills: 1,
      tripleKills: 1,
      quadraKills: 1,
      pentaKills: 1,
      largestMultiKill: 5,
    });
  });
});

describe("summariseMatch", () => {
  it("takes the queue, start, duration and patch from match-v5", () => {
    expect(summariseMatch(quietGame.matchId, quietGame.match)).toEqual({
      matchId: quietGame.matchId,
      queueId: 450,
      gameStart: new Date("2026-10-02T18:05:00.000Z"),
      gameDurationS: 1080,
      patch: "15.24",
    });
  });

  it("EUW1_7228304229: start and duration from the real timeline", () => {
    expect(summariseMatch("EUW1_7228304229", exampleMatch)).toMatchObject({
      gameStart: new Date("2024-12-15T00:21:42.714Z"),
      gameDurationS: 1540,
    });
  });

  it("stores a missing queue id as null", () => {
    const { queueId: _queueId, ...info } = quietGame.match.info;
    expect(summariseMatch("EUW1_1", { info }).queueId).toBeNull();
  });
});

describe("patchOf", () => {
  it.each([
    ["15.24.734.7485", "15.24"],
    ["14.1.553.1234", "14.1"],
    ["16.2", "16.2"],
  ])("%s -> %s", (gameVersion, patch) => {
    expect(patchOf(gameVersion)).toBe(patch);
  });
});
