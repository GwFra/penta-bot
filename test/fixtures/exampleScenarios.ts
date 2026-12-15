// Scenarios built from a real Riot timeline (test/fixtures/example.ts,
// match EUW1_7228304229) - see timelineMatch.ts for how the match is derived.
//
// What happens in this game (team 100 = p1-5, team 200 = p6-10):
//   p8 (team 200) quad ends 230.608s. In the next 30s: p2 (enemy) kills p8
//     at 251.281s, p8 kills p2 at 251.782s, p6 (p8's teammate) kills p5 at
//     258.829s. p8 took the next kill on their own team, so nothing was
//     stolen (Riot didn't award them a penta either - they died first).
//   p2 (team 100) quad ends 647.728s. p8 (enemy) kills p2 at 648.696s, then
//     p3 (p2's teammate) takes the ace at 655.142s - a stolen penta.
//     p6 (enemy) kills p1 at 677.559s.
import { data } from "./example.ts";
import { fromTimeline } from "./timelineMatch.ts";
import type { Scenario } from "./scenarios.ts";

const example = fromTimeline(data);
export const exampleMatch = example.match;
export const exampleTimeline = example.timeline;

const P3_STEALS_FROM_P2 = example.steal(3, 2, 655_142);

export const exampleScenarios: Scenario[] = [
  example.scenario({
    name: "team 100 party (p1-p5)",
    description:
      "A Discord party that queued together. p3 steals p2's penta; the " +
      "enemy kills in the window belong to untracked players.",
    tracked: [1, 2, 3, 4, 5],
    steals: { 2: [P3_STEALS_FROM_P2] },
  }),
  example.scenario({
    name: "team 200 party (p6-p10)",
    description:
      "p8's quad. p8 takes the next kill themselves (251.782s) before p6's " +
      "kill at 258.829s, so nothing was stolen.",
    knownBug:
      "p8's own kill is recorded as p8 stealing from themselves, and p6's " +
      "later kill is recorded as a second steal.",
    tracked: [6, 7, 8, 9, 10],
  }),
  example.scenario({
    name: "all ten players tracked",
    description:
      "Both teams are in the Discord. Only p3 -> p2 is a real steal; the " +
      "enemy kills in each window must be ignored.",
    knownBug:
      "No team check and no self-exclusion: p8 gets 3 steal rows (p2, " +
      "themselves, p6) and p2 gets 3 (p8, p3, p6).",
    tracked: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    steals: { 2: [P3_STEALS_FROM_P2] },
  }),
  example.scenario({
    name: "quad players only (p2 and p8, opposite teams)",
    description:
      "Each kills the other inside the other's steal window - neither is " +
      "a teammate, so neither is a steal.",
    knownBug:
      "p8 killing p2 at 648.696s is recorded as stealing p2's penta (and " +
      "vice versa), plus p8's self-steal.",
    tracked: [2, 8],
  }),
];
