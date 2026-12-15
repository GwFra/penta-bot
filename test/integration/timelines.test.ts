// Runs the Riot-format timeline fixtures - the real EUW1_7228304229
// (example.ts) and the shorter pentaAchieved.ts / pentaStolen.ts - through
// the same checks as the synthetic scenarios: analyseMatch on its own, then
// handleGameEnd end to end.
import { analyseMatch } from "../../src/features/pentas/analysis.ts";
import { handleGameEnd } from "../../src/features/games/tracking.ts";
import {
  exampleMatch,
  exampleScenarios,
  exampleTimeline,
} from "../fixtures/exampleScenarios.ts";
import {
  pentaAchieved,
  pentaScenarios,
  pentaStolen,
} from "../fixtures/pentaScenarios.ts";
import {
  emptyPresence,
  fakeRiot,
  presenceWithParty,
  routesFor,
  stubFetch,
  trackingDeps,
} from "../helpers.ts";

const multiKillsOf = (match: typeof exampleMatch) =>
  Object.fromEntries(
    match.info.participants.map((p) => [p.participantId, p.largestMultiKill]),
  );

describe("EUW1_7228304229 fixture", () => {
  it("derived match agrees with Riot's multikill events", () => {
    expect(multiKillsOf(exampleMatch)).toEqual({
      1: 2,
      2: 4,
      3: 1,
      4: 1,
      5: 2,
      6: 1,
      7: 2,
      8: 4,
      9: 2,
      10: 1,
    });
    expect(
      exampleMatch.info.participants.every((p) => p.pentaKills === 0),
    ).toBe(true);
    expect(exampleTimeline.info.frames).toHaveLength(27);
  });
});

describe("pentaAchieved / pentaStolen fixtures", () => {
  it("pentaAchieved: Riot logs a penta for p3 (Katarina) and nobody else", () => {
    const [p3] = pentaAchieved.match.info.participants.filter(
      (p) => p.pentaKills > 0,
    );
    expect(p3).toMatchObject({
      participantId: 3,
      pentaKills: 1,
      largestMultiKill: 5,
    });
  });

  it("pentaStolen: p3 (Samira) tops out at a quad, no pentas in the game", () => {
    expect(multiKillsOf(pentaStolen.match)[3]).toBe(4);
    expect(
      pentaStolen.match.info.participants.every((p) => p.pentaKills === 0),
    ).toBe(true);
  });
});

const timelineScenarios = [...exampleScenarios, ...pentaScenarios];

describe("analyseMatch - real timeline", () => {
  for (const scenario of timelineScenarios) {
    const test = scenario.knownBug ? it.fails : it;
    test(scenario.name, () => {
      expect(
        analyseMatch(scenario.match, scenario.timeline, scenario.trackedPuuids),
      ).toEqual(scenario.expected);
    });
  }
});

describe("handleGameEnd - real timeline", () => {
  for (const scenario of timelineScenarios) {
    const test = scenario.knownBug ? it.fails : it;
    test(scenario.name, async () => {
      const { deps } = trackingDeps({
        ...Object.fromEntries(
          scenario.trackedPuuids.map((p, i) => [`discord-${i}`, p]),
        ),
        updatedAt: "2024-12-15T00:21:00.000Z",
      });
      stubFetch(fakeRiot(routesFor(scenario)));

      await expect(
        handleGameEnd(presenceWithParty("party-real"), emptyPresence, deps),
      ).resolves.toEqual(scenario.expected);
    });
  }
});
