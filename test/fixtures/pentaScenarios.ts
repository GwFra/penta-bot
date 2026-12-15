// Scenarios for two shorter, synthetic timelines in the same format as
// example.ts. The same five-player Discord party (p1-p5, team 100) plays
// both games. See timelineMatch.ts for how the match is derived.
//
// pentaAchieved.ts (EUW1_7231050117) - Katarina (p3) gets a penta:
//   kills at 312.418s, 315.067s, 319.844s, 324.590s (quad), 331.206s (penta +
//   ace). Riot logs KILL_MULTI 2-5. Nobody else on team 100 gets a kill in
//   the 30s after the quad; p3's turret at 352.118s is outside it anyway.
//
// pentaStolen.ts (EUW1_7231122964) - Samira (p3) is denied a penta:
//   kills at 498.220s, 501.975s, 507.310s, 513.842s (quad), then Caitlyn (p1)
//   kills the last enemy, Annie (p10), at 517.406s for the ace. Riot logs
//   KILL_MULTI 2-4 for p3 and KILL_ACE for p1. No enemy gets a kill in the
//   window.
import { data as achievedData } from "./pentaAchieved.ts";
import { data as stolenData } from "./pentaStolen.ts";
import { fromTimeline } from "./timelineMatch.ts";
import type { Scenario } from "./scenarios.ts";

const PARTY = [1, 2, 3, 4, 5];
const EVERYONE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const pentaAchieved = fromTimeline(achievedData);
export const pentaStolen = fromTimeline(stolenData);

const CAITLYN_STEALS_FROM_SAMIRA = pentaStolen.steal(1, 3, 517_406);

export const pentaScenarios: Scenario[] = [
  pentaAchieved.scenario({
    name: "Katarina's penta, party tracked",
    description:
      "A clean penta: p3 gets all five kills. No steal should be recorded.",
    knownBug:
      "p3's own 5th kill lands in the steal window and is recorded as p3 " +
      "stealing a penta from themselves.",
    tracked: PARTY,
  }),
  pentaAchieved.scenario({
    name: "Katarina's penta, only Katarina tracked",
    description: "Solo-tracked player gets a penta - still no steal.",
    knownBug: "Same self-steal: the quad player is in their own killer list.",
    tracked: [3],
  }),
  pentaStolen.scenario({
    name: "Samira's penta stolen by Caitlyn, party tracked",
    description: "p1 takes the 5th kill 3.564s after p3's quad.",
    tracked: PARTY,
    steals: { 3: [CAITLYN_STEALS_FROM_SAMIRA] },
  }),
  pentaStolen.scenario({
    name: "Samira's penta stolen, Caitlyn not in the Discord",
    description:
      "Same game, but p1 isn't tracked - there's no user to record the " +
      "steal against, so it's dropped.",
    tracked: [2, 3, 4, 5],
  }),
  pentaStolen.scenario({
    name: "Samira's penta stolen, all ten players tracked",
    description:
      "No enemy kills in the window, so tracking the enemy team changes " +
      "nothing.",
    tracked: EVERYONE,
    steals: { 3: [CAITLYN_STEALS_FROM_SAMIRA] },
  }),
];
