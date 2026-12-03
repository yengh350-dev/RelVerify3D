import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  OPERATIONS_VERSION, applyIndustrialOperations, insideOperationZone,
  operationZoneEntry, speedLimitAt, speedLimitAlong, serviceTimeFor, operationalSummary,
} from '../dist/industrial-operations.js';
import { configuredWorld } from '../dist/scenario-config.js';
import { inspectScene } from '../dist/scene-preflight.js';
import { makeWorld, clearance, segmentSafe, DEVICES, METRIC_VERSION } from '../dist/mission-engine.js';
import { analyzeRun, compareRuns } from '../dist/experiment-analysis.js';

const config = (extra = {}) => ({ domain: 'warehouse', device: 'robot', layout: 'industrial-v1',
  dynamic: false, margin: .12, speed: 1, ordering: 'exact', operationProfile: 'shift', ...extra });
const plainWorld = () => ({ ...makeWorld('warehouse', 'robot'), size: [12, 12], obstacles: [],
  start: [-4, .35, 0], goals: [{ id: 'T1', name: '目标', pos: [4, .35, 0] }], dynamic: { enabled: false } });
const speedZone = (id, center, size, speedLimit) => ({ id, name: id, center, size, speedLimit, kind: 'speed' });

test('historical configuration without operations remains the same geometric baseline', () => {
  const old = { domain: 'warehouse', device: 'robot', dynamic: true };
  assert.deepEqual(configuredWorld(old), makeWorld('warehouse', 'robot'));
  const industrial = configuredWorld({ ...old, layout: 'industrial-v1' });
  assert.deepEqual(industrial, makeWorld('warehouse', 'robot', null, 'industrial-v1'));
  assert.equal(industrial.operations, undefined);
  assert.equal(industrial.dynamic.route.maxSpeed, undefined);
});

test('applying maintenance twice and restoring baseline never accumulates or loses equipment', () => {
  for (const domain of ['warehouse', 'factory']) {
    const world = makeWorld(domain, 'robot', null, 'industrial-v1');
    const baseline = structuredClone(world);
    applyIndustrialOperations(world, 'maintenance');
    const once = structuredClone(world);
    applyIndustrialOperations(world, 'maintenance');
    assert.deepEqual(world, once);
    assert.equal(world.obstacles.filter(o => o.operationalKeepout).length, 1);
    applyIndustrialOperations(world, 'shift');
    assert.equal(world.obstacles.filter(o => o.operationalKeepout).length, 0);
    assert.deepEqual(world.obstacles, baseline.obstacles);
    applyIndustrialOperations(world, 'baseline');
    assert.deepEqual(world, baseline);
  }
});

test('unsupported operating profile is rejected before mutating the input world', () => {
  for (const world of [makeWorld('warehouse'), makeWorld('campus', 'car'), makeWorld('workcell', 'arm')]) {
    const original = structuredClone(world);
    assert.throws(() => applyIndustrialOperations(world, 'maintenance'), /工业仓储/);
    assert.deepEqual(world, original);
  }
  const world = makeWorld('factory', 'robot', null, 'industrial-v1');
  assert.throws(() => applyIndustrialOperations(world, 'unrecognized'), /未知/);
  assert.equal(world.operations, undefined);
});

test('configured world clones user goals and normalizes unsupported dynamic domains', () => {
  const goals = [{ id: 'custom', name: '独立目标', pos: [-17, .35, -3] }];
  const original = structuredClone(goals);
  const world = configuredWorld(config({ goals, dynamic: true }));
  assert.equal(world.dynamic.enabled, true);
  assert.equal(world.operations.version, OPERATIONS_VERSION);
  world.goals[0].pos[0] = 19;
  assert.deepEqual(goals, original, 'world changes must not change the saved configuration');
  assert.equal(configuredWorld(config({ domain: 'workcell', device: 'arm', layout: 'legacy', operationProfile: 'baseline', dynamic: true })).dynamic.enabled, false);
});

test('modern replay uses recorded geometry and rules without accepting unrelated snapshot fields', () => {
  const c = config({ operationProfile: 'maintenance', dynamic: true });
  const snapshot = structuredClone(configuredWorld(c));
  snapshot.size = [50, 40];
  snapshot.obstacles[0].x = -11.75;
  snapshot.operations.zones[0].speedLimit = .25;
  snapshot.dynamic.route.maxSpeed = .7;
  snapshot.goals[0].name = '历史任务名称';
  snapshot.kind = 'campus'; snapshot.device = 'car'; snapshot.untrusted = 'ignore-me';
  const replay = configuredWorld(c, null, snapshot);
  assert.deepEqual(replay.size, [50, 40]);
  assert.equal(replay.obstacles[0].x, -11.75);
  assert.equal(replay.operations.zones[0].speedLimit, .25);
  assert.equal(replay.dynamic.route.maxSpeed, .7);
  assert.equal(replay.goals[0].name, '历史任务名称');
  assert.equal(replay.kind, 'warehouse');
  assert.equal(replay.device, 'robot');
  assert.equal(replay.untrusted, undefined);
  replay.operations.zones[0].speedLimit = .9;
  assert.equal(snapshot.operations.zones[0].speedLimit, .25, 'replay edits cannot mutate persisted evidence');
  const baselineSnapshot = { obstacles: [], operations: null, dynamic: { enabled: false }, goals: [] };
  const historical = configuredWorld(c, null, baselineSnapshot);
  assert.deepEqual(historical.obstacles, []);
  assert.equal(historical.operations, null);
  assert.deepEqual(historical.goals, []);
});

test('speed policy includes boundary contact, is full-height, and applies the strictest overlap', () => {
  const slow = speedZone('slow', [0, 0], [2, 4], .6);
  const slower = speedZone('slower', [1, 0], [2, 2], .3);
  const world = { operations: { zones: [slow, slower] } };
  assert.equal(insideOperationZone(slow, [-1, .35, 2]), true);
  assert.equal(speedLimitAt(world, [.5, .35, .5]), .3);
  assert.equal(speedLimitAt(world, [.5, 50, .5]), .3, 'policy uses ground projection at all heights');
  assert.equal(speedLimitAt(world, [-.5, .35, 1.5]), .6);
  assert.equal(speedLimitAt(world, [-1.01, .35, 0]), Infinity);
  assert.equal(speedLimitAt({ operations: { zones: [...world.operations.zones].reverse() } }, [.5, .35, .5]), .3);
});

test('a segment crossing a thin speed zone is limited even when both endpoints are outside', () => {
  const zone = speedZone('thin', [0, 0], [.02, 2], .4);
  const a = [-2, .35, 0], b = [2, .35, 0];
  assert.equal(insideOperationZone(zone, a), false);
  assert.equal(insideOperationZone(zone, b), false);
  assert.ok(Math.abs(operationZoneEntry(zone, a, b) - .4975) < 1e-12);
  assert.equal(speedLimitAlong({ operations: { zones: [zone] } }, a, b), .4);
  assert.equal(speedLimitAlong({ operations: { zones: [zone] } }, [-2, .35, 1.01], [2, .35, 1.01]), Infinity);
  assert.equal(operationZoneEntry(zone, [-2, .35, 1], [2, .35, 1]), .4975, 'edge tangency is included');
  assert.equal(operationZoneEntry(zone, [0, .35, 0], [0, .35, 0]), 0);
  assert.equal(operationZoneEntry(zone, [1, .35, 0], [1, .35, 0]), null);
});

test('maintenance keepout excludes the device footprint and cannot be flown over', () => {
  for (const device of ['robot', 'drone']) {
    const world = configuredWorld(config({ device, operationProfile: 'maintenance' }));
    const keepout = world.obstacles.find(o => o.operationalKeepout);
    world.obstacles = [keepout];
    const y = device === 'drone' ? world.height - DEVICES.drone.radius - .2 : .35;
    const p = [keepout.x + keepout.sx / 2 + DEVICES[device].radius / 2, y, keepout.z];
    assert.equal(insideOperationZone(world.operations.zones.find(z => z.kind === 'keepout'), p), false);
    assert.ok(clearance(world, p, device, 0, false) < 0, 'outside center still has an overlapping envelope');
    assert.equal(segmentSafe(world, [keepout.x - 4, y, keepout.z], [keepout.x + 4, y, keepout.z], device, 0, .12, false), false);
  }
});

test('summary reports only services attached to active goals and separates physical obstacles', () => {
  const world = configuredWorld(config({ operationProfile: 'maintenance' }));
  const summary = operationalSummary(world);
  assert.equal(summary.physicalObstacles, 18);
  assert.equal(summary.keepoutZones, 1);
  assert.equal(summary.speedZones, 3);
  assert.equal(summary.serviceSeconds, 21);
  assert.equal(summary.floorArea, 42 * 30);
  world.goals = [world.goals[1], { id: 'custom', name: '新任务', pos: [-17, .35, -3] }];
  assert.equal(serviceTimeFor(world, 'custom'), 0);
  assert.equal(operationalSummary(world).serviceSeconds, 6);
});

test('preflight distinguishes endpoint clearance from disconnected static reachability', () => {
  const world = plainWorld();
  world.obstacles = [{ id: 'wall', x: 0, z: 0, sx: .3, sz: 12, h: 4 }];
  assert.ok(clearance(world, world.goals[0].pos, 'robot', 0, false) > .12);
  const report = inspectScene(world, { margin: .12 });
  assert.equal(report.valid, false);
  assert.equal(report.checks.find(c => c.id === 'start').status, 'pass');
  assert.equal(report.checks.find(c => c.id === 'goal-T1').status, 'fail');
  assert.equal(report.tasks[0].staticReachable, false);
  assert.equal(report.tasks[0].pathLength_m, null);
});

test('preflight reports blocked start and targets inside a maintenance keepout', () => {
  const blocked = plainWorld();
  blocked.obstacles = [{ id: 'blocked-start', x: -4, z: 0, sx: 1, sz: 1, h: 2 }];
  assert.equal(inspectScene(blocked).checks.find(c => c.id === 'start').status, 'fail');
  const world = configuredWorld(config({ operationProfile: 'maintenance' }));
  const closure = world.obstacles.find(o => o.operationalKeepout);
  world.goals = [{ id: 'closed', name: '检修隔离区内目标', pos: [closure.x, .35, closure.z] }];
  const report = inspectScene(world);
  assert.equal(report.valid, false);
  assert.equal(report.checks.find(c => c.id === 'goal-closed').status, 'fail');
});

test('preflight flags a person route through equipment without asserting dynamic navigation success', () => {
  const world = plainWorld();
  world.goals = [{ id: 'T1', name: '可达目标', pos: [-4, .35, 3] }];
  world.dynamic = { enabled: true, radius: .42, height: 1.8, route: { center: [0, 0], span: 3, maxSpeed: 1.1 } };
  world.obstacles = [{ id: 'route-conflict', x: 0, z: 0, sx: 1, sz: 1, h: 2 }];
  const report = inspectScene(world);
  assert.equal(report.valid, false);
  assert.equal(report.checks.find(c => c.id === 'actor-route').status, 'fail');
  assert.match(report.basis, /不证明.*动态/);
});

test('preflight returns a vehicle curvature witness and keeps arm collision outside the kinematic check', () => {
  const car = plainWorld(); car.device = 'car';
  const vehicleReport = inspectScene(car);
  assert.equal(vehicleReport.tasks[0].staticReachable, true);
  assert.ok(vehicleReport.tasks[0].pathLength_m > 0);
  assert.equal(vehicleReport.tasks[0].routeSearch.method,'hybrid-a-star');
  assert.match(vehicleReport.checks.find(c => c.id === 'goal-T1').message, /初始车头朝向/);
  const arm = configuredWorld(config({ domain: 'workcell', device: 'arm', layout: 'legacy', operationProfile: 'baseline' }));
  const armReport = inspectScene(arm);
  assert.equal(armReport.startClearance_m, null);
  assert.ok(armReport.tasks.every(t => t.clearance_m === null));
  assert.match(armReport.checks.find(c => c.id === 'fidelity').message, /未建模.*自碰撞/);
});

test('changed operating profile is a controlled-condition difference even before ranking', () => {
  const base = { id: 'a', status: 'completed', config: config(), result: { metrics: {} } };
  const changed = structuredClone(base); changed.id = 'b'; changed.config.operationProfile = 'maintenance';
  const report = compareRuns([base, changed]);
  assert.equal(report.comparable, false);
  assert.equal(report.ranked, false);
  assert.ok(report.differences.some(d => d.field === 'operationProfile'));
  assert.equal(analyzeRun(base).eligible, false);
});

function operationResult(id = 'operation') {
  const c = config({ goals: [{ id: 'T1', name: '交接目标', pos: [-17, .35, -3] }] });
  const world = configuredWorld(c);
  return { id, name: id, status: 'completed', config: c, result: {
    schemaVersion: 5, source: 'server-worker', engine: 'deterministic kinematic simulation',
    engineVersion: 'fixed-engine', step_s: .05,
    world: { ...structuredClone(world), geometryHash: 'a'.repeat(64) },
    metrics: { metricVersion: METRIC_VERSION, status: 'completed', completed: ['T1'],
      distance: 12, simTime: 20, planningMS: 5, expanded: 20, collisions: 0,
      minClearance: .2, collisionChecksModelled: true, serviceTime_s: 4, waitTime_s: 0,
      zoneViolationCount: 0, zoneViolationTime_s: 0, emergencyStops: 0 },
  } };
}

test('completed operational runs need service and rule evidence before they can rank', () => {
  const run = operationResult();
  assert.equal(analyzeRun(run).eligible, true);
  for (const field of ['serviceTime_s', 'waitTime_s', 'zoneViolationCount', 'zoneViolationTime_s']) {
    const incomplete = structuredClone(run); delete incomplete.result.metrics[field];
    assert.equal(analyzeRun(incomplete).status, 'unknown', field);
    assert.equal(analyzeRun(incomplete).eligible, false, field);
  }
  delete run.result.world.operations;
  assert.equal(analyzeRun(run).status, 'unknown');
});

test('operating profile mismatch and partial service cannot count as completed work', () => {
  const mismatch = operationResult(); mismatch.result.world.operations.profile = 'maintenance';
  assert.equal(analyzeRun(mismatch).status, 'unknown');
  const partial = operationResult(); partial.result.metrics.serviceTime_s = 3.95;
  assert.equal(analyzeRun(partial).status, 'incomplete');
  assert.equal(analyzeRun(partial).eligible, false);
  assert.match(analyzeRun(partial).label, /作业停留/);
});

test('zero collision with recorded zone overspeed is ineligible for successful performance ranking', () => {
  for (const field of ['zoneViolationCount', 'zoneViolationTime_s']) {
    const run = operationResult(); run.result.metrics[field] = .05;
    const result = analyzeRun(run);
    assert.equal(result.status, 'unsafe', field);
    assert.equal(result.eligible, false, field);
    assert.match(result.label, /区域超速/);
  }
  const first = operationResult('first'), second = operationResult('second');
  second.result.metrics.zoneViolationCount = 1;
  assert.equal(compareRuns([first, second]).ranked, false);
});

test('identical operation records rank but changed effective rules or metric versions do not', () => {
  const first = operationResult('first'), second = operationResult('second');
  second.config.ordering = 'optimal';
  assert.equal(compareRuns([first, second]).ranked, true);
  second.result.world.operations.zones[0].speedLimit = .2;
  let result = compareRuns([first, second]);
  assert.equal(result.ranked, false);
  assert.ok(result.differences.some(d => d.field === 'operations'));
  second.result.world.operations = structuredClone(first.result.world.operations);
  second.result.metrics.metricVersion = 'candidate-accounting-v2';
  result = compareRuns([first, second]);
  assert.equal(result.ranked, false);
  assert.ok(result.differences.some(d => d.field === 'metricVersion'));
});

function workerRun(configuration) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../server/worker.mjs', import.meta.url), { workerData: { config: configuration } });
    const timer = setTimeout(() => { worker.terminate(); reject(Error('isolated evidence worker timed out')); }, 15_000);
    worker.on('error', error => { clearTimeout(timer); reject(error); });
    worker.on('message', message => {
      if (message.type === 'result') { clearTimeout(timer); resolve(message.result); }
      else if (message.type === 'error') { clearTimeout(timer); reject(Error(message.error)); }
    });
    worker.on('exit', code => { clearTimeout(timer); if (code !== 0) reject(Error(`worker exit ${code}`)); });
  });
}

test('worker evidence fingerprints all executable modules and distinguishes identical geometry with different policies', async () => {
  const c = config({ goals: [{ id: 'T1', name: '近端交接', pos: [-17, .35, -3] }] });
  const baseline = await workerRun({ ...c, operationProfile: 'baseline' });
  const shift = await workerRun(c);
  assert.equal(baseline.metrics.status, 'completed');
  assert.equal(shift.metrics.status, 'completed');
  assert.deepEqual(shift.world.obstacles, baseline.world.obstacles, 'physical layout is held fixed');
  assert.notEqual(shift.world.geometryHash, baseline.world.geometryHash, 'rule conditions must enter identity');
  assert.equal(shift.world.operations.profile, 'shift');
  assert.equal(baseline.world.operations, null);
  assert.equal(shift.schemaVersion, 6);
  assert.equal(shift.metrics.handovers.length, shift.world.goals.length);
  assert.deepEqual(shift.engineSources, ['mission-engine.js', 'industrial-operations.js', 'scenario-config.js']);
  const expected = createHash('sha256');
  for (const file of shift.engineSources) expected.update(file).update(readFileSync(new URL('../dist/' + file, import.meta.url)));
  assert.equal(shift.engineVersion, expected.digest('hex'));
  assert.equal(analyzeRun({ status: 'completed', config: c, result: shift }).eligible, true);
  assert.ok(shift.trajectory.some(frame => Number.isFinite(frame.speedLimit_mps)), 'replay frames preserve active limits');
  assert.ok(baseline.trajectory.every(frame => frame.speedLimit_mps === null));
  assert.ok(shift.trajectory.some(frame => frame.operationPhase === 'service'));
  assert.equal(shift.trajectory.at(-1).operationPhase, 'complete');
});
