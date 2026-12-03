import { createScene, mutateScenario, parseQuery, runEpisode, conclude, STRATEGIES, VERSION, RELATION_METRIC_VERSION } from "./engine.js";

export function compareObservationStrategies(config) {
  const query = parseQuery(config.query);
  if (query.error) throw new Error(query.error);
  const memory = createScene(config.scene);
  const world = config.change === "none" ? memory : mutateScenario(memory, config.change, config.seed, query);
  const rows = Object.keys(STRATEGIES).map(strategy => {
    const result = runEpisode(memory, world, query, strategy, config.budget, config.seed);
    const verdict = conclude(result.run);
    return {
      strategy, outcome: result.outcome, steps: result.steps, travel: result.travel,
      fresh: verdict.fresh.length, dependencies: verdict.dependencyCount, views: result.run.used,
      confirmedId: result.answered ? result.answer : null,
      matchesTruth: result.answered ? result.correct : null,
    };
  });
  return { schema: "relverify3d.relation-policy-comparison.v1", engineVersion: VERSION,
    metricVersion: RELATION_METRIC_VERSION, config: {...config}, rows };
}
