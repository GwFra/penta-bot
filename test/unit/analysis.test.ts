import { analyseMatch } from "../../src/features/pentas/analysis.ts";
import { scenarios } from "../fixtures/scenarios.ts";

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
