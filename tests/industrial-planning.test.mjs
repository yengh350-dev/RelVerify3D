import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, Mission, DEVICES, dynamicAt, clearance, segmentSafe, sweptSegmentSafe,
  dynamicSweepClearance, gridHeuristic, planPath, brakingSpeedLimit, METRIC_VERSION } from '../dist/mission-engine.js';
import { applyIndustrialOperations, speedLimitAt } from '../dist/industrial-operations.js';

function openWorld() {
  const world = makeWorld('warehouse', 'robot');
  world.size = [20, 14]; world.obstacles = []; world.dynamic.enabled = false;
  world.start = [-8, .35, 0]; world.goals = [{ id: 'T1', name: '交接', pos: [8, .35, 0] }];
  return world;
}

test('lattice heuristic is the exact obstacle-free 8/26-neighbour cost', () => {
  assert.equal(gridHeuristic([0, 0, 0], [3, 0, 4]), 1 + 3 * Math.SQRT2);
  assert.equal(gridHeuristic([0, 0, 0], [4, 3, 2]), 1 + Math.SQRT2 + 2 * Math.sqrt(3));
  assert.equal(gridHeuristic([2, 3, 4], [2, 3, 4], .4), 0);
});

test('grid heuristic preserves the reference grid objective and reduces aggregate expansions', () => {
  let reference = 0, candidate = 0;
  for (const kind of ['warehouse', 'factory']) {
    const w = makeWorld(kind, 'robot', null, 'industrial-v1'); w.dynamic.enabled = false;
    const points = [w.start, ...w.goals.map(g => g.pos)];
    for (let i = 0; i < points.length - 1; i++) for (let j = i + 1; j < points.length; j++) {
      const a = planPath(w, points[i], points[j], { shortcut: false, dynamic: false, heuristic: 'euclidean' });
      const b = planPath(w, points[i], points[j], { shortcut: false, dynamic: false, heuristic: 'grid' });
      assert.equal(b.ok, a.ok, `${kind} ${i}->${j}`);
      assert.ok(a.ok);
      assert.ok(Math.abs(a.gridLength - b.gridLength) < 1e-8);
      for (let k = 1; k < b.path.length; k++) assert.ok(segmentSafe(w, b.path[k - 1], b.path[k], 'robot', 0, .12, false));
      reference += a.expanded; candidate += b.expanded;
    }
  }
  assert.ok(candidate < reference, `${candidate} < ${reference}`);
});

test('continuous actor sweep detects a crossing missed by both endpoint checks', () => {
  const w = openWorld();
  w.dynamic = { enabled: true, radius: .42, height: 1.8, route: { center: [0, 0], span: 8, maxSpeed: 40 } };
  const p = [0, .35, 0];
  assert.ok(clearance(w, p, 'robot', -.05) > .12);
  assert.ok(clearance(w, p, 'robot', .05) > .12);
  assert.equal(sweptSegmentSafe(w, p, p, 'robot', -.05, .1), false);
  const m = new Mission(w); m.pos = p; m.t = .05;
  m.stepFrom = p.slice(); m.stepTime = -.05; m.stepDuration = .1; m.record();
  assert.equal(m.collisions, 1); assert.ok(m.minSweptClearance < 0);
});

test('moving actor clearance lower bound contains densely sampled closest approach', () => {
  const w = applyIndustrialOperations(makeWorld('warehouse', 'drone', null, 'industrial-v1'), 'shift');
  w.obstacles = []; w.size = [100, 100]; w.height = 20;
  for (const [a, b, start, duration] of [
    [[-4, 2.7, -1.5], [-2, 3, -1], 5, .15],
    [[7, 1, -1], [6, 1, -1.5], 12, .25],
    [[-1, 6, 2], [3, 5, -3], 20, .5],
  ]) {
    let sampled = Infinity;
    for (let k = 0; k <= 2000; k++) {
      const u = k / 2000, p = a.map((v, i) => v + (b[i] - v) * u), q = dynamicAt(w, start + duration * u);
      const dy = Math.max(p[1] - w.dynamic.height, -p[1], 0);
      sampled = Math.min(sampled, Math.hypot(p[0] - q[0], p[2] - q[2], dy) - DEVICES.drone.radius - w.dynamic.radius);
    }
    const bound = dynamicSweepClearance(w, a, b, 'drone', start, duration);
    assert.ok(bound <= sampled + 1e-8, `${bound} <= ${sampled}`);
    assert.ok(sampled - bound < .005, 'analytic bound remains useful rather than arbitrarily inflated');
  }
});

test('industrial walking speed is bounded while geometric baseline keeps legacy phase', () => {
  const w = makeWorld('warehouse', 'robot', null, 'industrial-v1');
  assert.equal(dynamicAt(w, 1)[0], Math.sin(.32) * w.dynamic.route.span);
  applyIndustrialOperations(w, 'shift');
  for (let t = 0; t < 100; t += .2) {
    const a = dynamicAt(w, t), b = dynamicAt(w, t + .001);
    assert.ok(Math.hypot(b[0] - a[0], b[2] - a[2]) / .001 <= 1.1 + 1e-6);
  }
});

test('anticipatory speed envelope brakes before a zone without ideal-stop intervention', () => {
  const w = openWorld();
  w.operations = { profile: 'test', zones: [{ id: 'SLOW', kind: 'speed', center: [0, 0], size: [2, 4], speedLimit: .3 }], serviceSeconds: { T1: 2 } };
  assert.ok(brakingSpeedLimit(w, [-1.2, .35, 0], [[8, .35, 0]], .8) < 1.2);
  assert.equal(brakingSpeedLimit(w, [0, .35, 0], [[8, .35, 0]], .8), .3);
  const m = new Mission(w); m.start(); let previous = 0, entered = false, serviceSeen = false;
  for (let i = 0; i < 7202 && m.status === 'running'; i++) {
    m.tick(.05);
    assert.ok(Math.abs(m.speed - previous) <= .8 * .05 + 1e-8, `${m.t} acceleration`);
    previous = m.speed;
    if (Number.isFinite(speedLimitAt(w, m.pos))) { entered = true; assert.ok(m.speed <= .3 + 1e-8); }
    if (m.operationPhase === 'service' && !serviceSeen) {
      serviceSeen = true; const remaining = m.serviceRemaining_s, time = m.t;
      assert.deepEqual(m.completed, []); m.pause(); m.tick(.05);
      assert.equal(m.serviceRemaining_s, remaining); assert.equal(m.t, time); m.start();
    }
  }
  assert.ok(entered && serviceSeen); assert.equal(m.status, 'completed');
  assert.equal(m.emergencyStops, 0); assert.equal(m.zoneViolationCount, 0);
  assert.ok(Math.abs(m.serviceTime_s - 2) < 1e-8);
  assert.equal(m.export().result.metricVersion, METRIC_VERSION);
  assert.ok(m.log.some(e => e.kind === 'service_start') && m.log.some(e => e.kind === 'service_complete'));
});

for (const kind of ['warehouse', 'factory']) for (const profile of ['shift', 'maintenance']) {
  test(`${kind}/${profile} dynamic industrial tasks complete with continuous clearance and service evidence`, () => {
    const w = applyIndustrialOperations(makeWorld(kind, 'robot', null, 'industrial-v1'), profile);
    const m = new Mission(w, { ordering: 'optimal' }); m.start();
    for (let i = 0; i < 7202 && m.status === 'running'; i++) m.tick(.05);
    assert.equal(m.status, 'completed'); assert.equal(m.completed.length, 5);
    assert.equal(m.collisions, 0); assert.ok(m.minSweptClearance >= .12 - 1e-8);
    assert.ok(Math.abs(m.serviceTime_s - 21) < 1e-7);
    assert.equal(m.zoneViolationCount, 0); assert.equal(m.zoneViolationTime_s, 0);
    assert.equal(m.log.filter(e => e.kind === 'service_complete').length, 5);
  });
}
