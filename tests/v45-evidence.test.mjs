import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRun, compareRuns } from '../dist/experiment-analysis.js';
import { configuredWorld } from '../dist/scenario-config.js';
import { METRIC_VERSION } from '../dist/mission-engine.js';

function recorded(id = 'a', goalId = 'T1') {
  const config = { domain: 'warehouse', device: 'robot', speed: 1, margin: .12, dynamic: false,
    ordering: 'exact', layout: 'industrial-v1', operationProfile: 'shift',
    goals: [{ id: goalId, name: '交接点', pos: [-17, .35, -3] }] };
  const world = configuredWorld(config);
  return { id, config, status: 'completed', result: {
    source: 'server-worker', engine: 'deterministic kinematic simulation', schemaVersion: 5,
    engineVersion: 'a'.repeat(64), step_s: .05, world: { ...world, geometryHash: 'b'.repeat(64) },
    metrics: { status: 'completed', completed: [goalId], metricVersion: METRIC_VERSION,
      distance: 8, simTime: 14, expanded: 24, planningMS: 1, minClearance: .2, collisions: 0,
      collisionChecksModelled: true, serviceTime_s: 4, waitTime_s: 0, zoneViolationCount: 0, zoneViolationTime_s: 0 },
  } };
}

test('a pair with two absent engine versions stays inspectable and receives no ranking', () => {
  const left = recorded(), right = recorded('b');
  assert.equal(compareRuns([left, right]).ranked, true);
  delete left.result.engineVersion;
  for (const missing of [undefined, null, '', '  ']) {
    right.result.engineVersion = missing;
    const compared = compareRuns([left, right]);
    assert.deepEqual(compared.analyses.map(a => a.metrics.distance), [8, 8]);
    assert.equal(compared.ranked, false);
    assert.equal(compared.comparable, false);
    assert.deepEqual(compared.tradeoffs, []);
    assert.ok(compared.differences.some(d => d.field === 'engineVersion' && d.missing));
  }
});

test('a missing, malformed or partial service schedule cannot make a prescribed stop appear free', () => {
  for (const schedule of [undefined, null, {}, { T2: 6 }, { T1: '4' }, { T1: NaN }, { T1: Infinity }, { T1: -1 }, []]) {
    const run = recorded();
    run.result.world.operations.serviceSeconds = schedule;
    run.result.metrics.serviceTime_s = 0;
    const result = analyzeRun(run);
    assert.equal(result.status, 'unknown');
    assert.match(result.reasons[0], /停留/);
    assert.equal(compareRuns([run, { ...run, id: 'b' }]).ranked, false);
  }
});

test('an explicit zero and the documented implicit zero for custom v1 stops are valid', () => {
  for (const id of ['T1', 'CUSTOM']) {
    const run = recorded('a', id);
    if (id === 'T1') run.result.world.operations.serviceSeconds.T1 = 0;
    run.result.metrics.serviceTime_s = 0;
    assert.equal(analyzeRun(run).eligible, true);
  }
});

test('impossible timing and fractional node counts cannot qualify for comparison', () => {
  const run = recorded();
  run.result.metrics.waitTime_s = 10;
  assert.equal(analyzeRun(run).eligible, true, 'exactly the available total time');
  run.result.metrics.waitTime_s += 1;
  assert.match(analyzeRun(run).label, /时间记录/);
  run.result.metrics.waitTime_s = 0;
  run.result.metrics.expanded = .8;
  assert.equal(analyzeRun(run).eligible, false);
});

test('extra or duplicate completion ids cannot confer a completed result', () => {
  for (const extra of ['T1', 'OTHER']) {
    const run = recorded();
    run.result.metrics.completed.push(extra);
    assert.equal(analyzeRun(run).eligible, false);
    assert.match(analyzeRun(run).label, /任务集合/);
  }
});

test('incomplete speed zones and inconsistent maintenance or baseline evidence cannot rank', () => {
  for (const change of [
    (r, ops) => { ops.zones = []; },
    (r, ops) => { ops.zones[0].speedLimit = null; },
    (r, ops) => { ops.zones[1].size = [1, 0]; },
    (r, ops) => { r.config.operationProfile = ops.profile = 'maintenance'; },
    r => { r.config.operationProfile = 'baseline'; },
  ]) {
    const run = recorded();
    change(run, run.result.world.operations);
    assert.equal(analyzeRun(run).status, 'unknown');
  }
});

test('a damaged task entry shows a comparison reason without throwing', () => {
  const left = recorded(), right = recorded('b');
  right.result.world.goals[0] = null;
  const comparison = compareRuns([left, right]);
  assert.equal(comparison.ranked, false);
  assert.ok(comparison.differences.some(d => d.field === 'goals' && d.missing));
});

function barnRun(id, ordering, costModelHash) {
  const run = recorded(id);
  Object.assign(run.config, { domain: 'barn', mapId: 5, ordering, layout: 'legacy', operationProfile: 'baseline' });
  run.result.world.operations = null;
  if (costModelHash !== undefined) run.result.costModelHash = costModelHash;
  return run;
}

test('only BARN learned runs require a valid model digest for comparison with non-learning baselines', () => {
  const baseline = barnRun('fixed', 'exact');
  const otherBaseline = barnRun('optimal', 'optimal');
  assert.equal(compareRuns([baseline, otherBaseline]).ranked, true);
  const validHash = 'ab'.repeat(32);
  for (const hash of [undefined, null, '', 'old-model', 42]) {
    const result = compareRuns([baseline, barnRun('learned', 'learned', hash)]);
    assert.equal(result.ranked, false);
    assert.ok(result.differences.some(d => d.field === 'costModelHash' && d.missing));
    assert.ok(result.reasons.some(r => r.includes('学习排序模型指纹')));
  }
  assert.equal(compareRuns([baseline, otherBaseline, barnRun('learned', 'learned', validHash)]).ranked, true);
});

test('mixed BARN comparisons reject different learned model weights even alongside a fixed baseline', () => {
  const hash = 'ab'.repeat(32);
  const left = barnRun('learned-a', 'learned', hash), baseline = barnRun('fixed', 'exact');
  const right = barnRun('learned-b', 'learned', hash.toUpperCase());
  assert.equal(compareRuns([right, baseline, left]).ranked, true);
  right.result.costModelHash = 'cd'.repeat(32);
  const result = compareRuns([right, baseline, left]);
  assert.equal(result.ranked, false);
  assert.deepEqual(result.differences.find(d => d.field === 'costModelHash')?.values, [right.result.costModelHash, hash]);
  assert.ok(result.reasons.some(r => r.includes('模型指纹不同')));
});
