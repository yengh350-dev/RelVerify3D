import test from "node:test";
import assert from "node:assert/strict";
import { analyzeRun, compareRuns } from "../dist/experiment-analysis.js";
import { makeWorld, planPath, Mission, METRIC_VERSION } from "../dist/mission-engine.js";
import { parseQuery, createScene, mutateScenario, runEpisode, benchmark } from "../dist/engine.js";

function fixture(id, ordering = "exact", distance = 10) {
  return { id, name: id, status: "completed",
    config: { domain: "warehouse", device: "robot", speed: 1, margin: .12, ordering, dynamic: false, mapId: 0 },
    result: { source: "server-worker", engine: "deterministic kinematic simulation", engineVersion: "a".repeat(64), schemaVersion: 5, step_s: .05,
      world: { size: [24, 18], start: [-10, .35, -7], geometryHash: "a".repeat(64),
        goals: [{ id: "T1", name: "Pick", pos: [0, .35, -7] }] },
      metrics: { metricVersion: METRIC_VERSION, status: "completed", completed: ["T1"],
        distance, simTime: 12, planningMS: 1, expanded: 20, collisions: 0, minClearance: .2, collisionChecksModelled: true } } };
}
test("exact ordering accounts for all candidate searches, including unselected paths", () => {
  const world = makeWorld("warehouse", "robot"); world.dynamic.enabled = false;
  const plans = world.goals.map(goal => planPath(world, world.start, goal.pos, { margin: .12, time: 0 }));
  const expanded = plans.reduce((sum, plan) => sum + plan.expanded, 0);
  assert.ok(expanded > 0);
  const mission = new Mission(world, { ordering: "exact", margin: .12 });
  mission.start();
  assert.equal(mission.expanded, expanded);
  assert.equal(mission.target.id, "T1");
  assert.equal(mission.export().result.metricVersion, METRIC_VERSION);
  assert.ok(mission.planMS >= 0);
});
test("two shelves queries use distinct instances in Chinese and English", () => {
  for (const query of ["找两个货架之间的箱子", "找两排货架之间的箱子", "find box between two shelves", "find box between 2 shelves"]) {
    const parsed = parseQuery(query);
    assert.equal(parsed.error, undefined, query);
    assert.equal(parsed.target, "box");
    assert.deepEqual(parsed.anchors, ["shelf", "shelf"]);
  }
  assert.ok(parseQuery("找货架之间的箱子").error);
});
test("all observation strategies share the same evidence gate while retaining native decisions", () => {
  const memory = createScene(), world = mutateScenario(memory, "anchor-moved"), query = parseQuery("找沙发和书柜之间的椅子");
  for (const strategy of ["joint", "target", "coverage", "random", "stale"]) {
    const result = runEpisode(memory, world, query, strategy, 1, 2026);
    assert.equal(result.answered, result.outcome === "verified");
    assert.equal(result.acceptedCorrect, result.answered && result.correct);
  }
  const coverage = runEpisode(memory, world, query, "coverage", 1, 2026);
  assert.equal(coverage.nativeAnswered, true);
  assert.equal(coverage.answered, false);
  assert.equal(coverage.outcome, "inconclusive");
});
test("warehouse benchmark uses the real parser and exports the common acceptance protocol", async () => {
  const b = await benchmark({ episodes: 6, kind: "warehouse", budget: 1, seed: 42 });
  assert.equal(b.schema, "relverify3d.benchmark.v2");
  assert.equal(b.query.error, undefined);
  assert.deepEqual(b.query.anchors, ["shelf", "shelf"]);
  assert.ok(b.records.every(r => r.answered === (r.outcome === "verified")));
  assert.ok(b.summary.every(s => s.predictionAccuracy === s.accuracy));
});
test("equal-condition completed runs rank distance and expose computation tradeoffs", () => {
  const first = fixture("first"), second = fixture("second", "optimal", 8);
  second.result.metrics.planningMS = 3; second.result.metrics.expanded = 80;
  const compared = compareRuns([first, second]);
  assert.equal(compared.comparable, true);
  assert.equal(compared.ranked, true);
  assert.equal(compared.rankings[0].id, "second");
  assert.equal(compared.rankings[0].deltaPercent, -20);
  assert.deepEqual(compared.tradeoffs[1], { id: "second", distanceDelta: -2, planningDelta: 2, expandedDelta: 60 });
});
test("changed controlled conditions never yield an algorithm ranking", () => {
  for (const [field, value] of [["speed", .5], ["margin", .1], ["dynamic", true], ["device", "drone"], ["domain", "factory"]]) {
    const a = fixture("a"), b = fixture("b", "optimal"); b.config[field] = value;
    const result = compareRuns([a, b]);
    assert.equal(result.comparable, false, field);
    assert.equal(result.ranked, false, field);
    assert.ok(result.differences.some(d => d.field === field), field);
  }
});
test("effective geometry and engine metadata must match, not just scene names", () => {
  for (const mutate of [
    b => b.result.world.goals[0].pos[0] = 3,
    b => b.result.world.start[0] = -9,
    b => b.result.world.size[0] = 30,
    b => b.result.world.geometryHash = "b".repeat(64),
    b => b.result.step_s = .1,
    b => b.result.metrics.metricVersion = "legacy-v1",
    b => b.result.source = "browser-preview",
    b => b.result.engineVersion = "changed-controller",
    b => b.config.sensorNoise = .2,
  ]) {
    const a = fixture("a"), b = fixture("b"); mutate(b);
    assert.equal(compareRuns([a, b]).ranked, false);
    assert.equal(compareRuns([a, b]).comparable, false);
  }
});
test("BARN map changes are detected even with identical task coordinates", () => {
  const a = fixture("a"), b = fixture("b");
  a.config.domain = b.config.domain = "barn";
  a.config.mapId = 3; b.config.mapId = 4;
  assert.ok(compareRuns([a, b]).differences.some(d => d.field === "mapId"));
});
test("short failed trajectories cannot outrank completed missions", () => {
  const a = fixture("a"), b = fixture("b", "optimal", 1);
  b.result.metrics.status = "timeout"; b.result.metrics.completed = [];
  assert.equal(analyzeRun(b).status, "incomplete");
  assert.equal(analyzeRun(b).eligible, false);
  const result = compareRuns([a, b]);
  assert.equal(result.comparable, true);
  assert.equal(result.ranked, false);
  assert.deepEqual(result.rankings, []);
});
test("unmodelled arm collision fields are unknown, including legacy numeric zeroes", () => {
  const run = fixture("arm"); run.config.device = "arm";
  run.result.metrics.collisionChecksModelled = false;
  const result = analyzeRun(run);
  assert.equal(result.status, "unmodelled");
  assert.equal(result.metrics.collisions, null);
  assert.equal(result.metrics.minClearance, null);
  assert.equal(result.eligible, false);
});
test("completed navigation must meet clearance and collision constraints", () => {
  const run = fixture("unsafe"); run.result.metrics.minClearance = .1;
  assert.equal(analyzeRun(run).status, "unsafe");
  run.result.metrics.minClearance = .2; run.result.metrics.collisions = 1;
  assert.equal(analyzeRun(run).status, "unsafe");
  run.result.metrics.collisions = 0; run.result.metrics.planningMS = null;
  assert.equal(analyzeRun(run).status, "unknown");
  assert.equal(analyzeRun(run).metrics.planningMS, null);
});
test("historical results remain inspectable but incomplete evidence is not ranked", () => {
  const a = fixture("a"), b = fixture("b");
  delete a.result.world.geometryHash; delete b.result.world.geometryHash;
  assert.equal(compareRuns([a, b]).comparable, true);
  assert.equal(compareRuns([a, b]).ranked, false);
  delete a.result.metrics.metricVersion; delete b.result.metrics.metricVersion;
  assert.equal(analyzeRun(a).metricVersion, "legacy-v1");
  assert.ok(compareRuns([a, b]).reasons.some(reason => reason.includes("旧计量版本")));
});
test("goal labels do not change equivalence; pending, missing or partial records remain ineligible", () => {
  const a = fixture("a"), b = fixture("b"); b.result.world.goals[0].name = "Renamed only";
  assert.equal(compareRuns([a, b]).ranked, true);
  b.status = "running"; assert.equal(analyzeRun(b).status, "pending");
  b.status = "completed"; b.result.metrics.completed = []; assert.equal(analyzeRun(b).status, "incomplete");
  delete b.result; assert.equal(analyzeRun(b).status, "unknown");
  assert.equal(compareRuns([]).ranked, false);
});
