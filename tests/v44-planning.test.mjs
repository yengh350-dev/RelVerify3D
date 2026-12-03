import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, planPath, segmentSafe, norm } from '../dist/mission-engine.js';

function world(device = 'robot') {
  const w = makeWorld('warehouse', device);
  w.size = [14, 14]; w.height = 8; w.gridResolution = .4;
  w.obstacles = []; w.dynamic.enabled = false;
  w.start = [-5, device === 'drone' ? 2 : .35, 0];
  return w;
}
function assertSafe(w, p, options = {}) {
  assert.equal(p.ok, true, p.error);
  for (let i = 1; i < p.path.length; i++)
    assert.ok(segmentSafe(w, p.path[i - 1], p.path[i], w.device, options.time || 0, .12, options.dynamic ?? false));
}

for (const device of ['robot', 'drone']) test(`dominated-edge pruning retains thin-barrier protection for ${device}`, () => {
  const w = world(device), goal = [5, w.start[1], 0];
  w.obstacles = [{ id: 'thin-wall', x: 0, z: 0, sx: .015, sz: 8, h: 7.9 }];
  assert.equal(segmentSafe(w, w.start, goal, device, 0, .12, false), false);
  const grid = planPath(w, w.start, goal, { dynamic: false, shortcut: false, heuristic: 'grid' });
  const euclidean = planPath(w, w.start, goal, { dynamic: false, shortcut: false, heuristic: 'euclidean' });
  assertSafe(w, grid); assertSafe(w, euclidean);
  assert.ok(Math.abs(grid.gridLength - euclidean.gridLength) < 1e-8);
  assert.ok(grid.length > norm(w.start, goal) + 2);
});

test('3D planning retains a safe route above a low obstacle', () => {
  const w = world('drone'), goal = [5, 2, 0];
  w.obstacles = [{ id: 'low-roof', x: 0, z: 0, sx: 1, sz: 14, h: 2 }];
  const p = planPath(w, w.start, goal, { dynamic: false, heuristic: 'grid' });
  assertSafe(w, p);
  assert.ok(p.path.some(v => v[1] >= 2.94));
});

test('unreachable full-height wall does not become traversable after pruning', () => {
  const w = world('robot');
  w.obstacles = [{ id: 'wall', x: 0, z: 0, sx: .01, sz: 14, h: 8 }];
  const p = planPath(w, w.start, [5, .35, 0], { dynamic: false, heuristic: 'grid' });
  assert.equal(p.ok, false); assert.ok(p.expanded > 0);
});

test('editing geometry immediately invalidates formerly direct connections', () => {
  const w = world(), goal = [5, .35, 0];
  assert.equal(planPath(w, w.start, goal, { dynamic: false }).length, 10);
  w.obstacles.push({ id: 'new-wall', x: 0, z: 0, sx: 1, sz: 6, h: 4 });
  const p = planPath(w, w.start, goal, { dynamic: false });
  assertSafe(w, p); assert.ok(p.length > 10);
  w.obstacles = [];
  assert.equal(planPath(w, w.start, goal, { dynamic: false }).length, 10);
});

test('repeat search preserves exact tie ordering and waypoint positions', () => {
  const w = world();
  w.obstacles.push({ id: 'symmetric', x: 0, z: 0, sx: 2, sz: 5, h: 4 });
  for (const heuristic of ['euclidean', 'grid']) for (const shortcut of [false, true]) {
    const options = { dynamic: false, heuristic, shortcut };
    const a = planPath(w, w.start, [5, .35, 0], options);
    const b = planPath(w, w.start, [5, .35, 0], options);
    assertSafe(w, a); assert.deepEqual(a.path, b.path); assert.deepEqual(a.raw, b.raw);
    assert.equal(a.gridLength, b.gridLength); assert.equal(a.expanded, b.expanded);
  }
});

test('a dynamic snapshot still blocks the current direct edge', () => {
  const w = world();
  w.dynamic = { enabled: true, radius: .55, height: 1.8, route: { center: [0, 0], span: 5, maxSpeed: 1 } };
  const p = planPath(w, w.start, [5, .35, 0], { dynamic: true, time: 0, heuristic: 'grid' });
  assertSafe(w, p, { dynamic: true }); assert.ok(p.length > 10);
});

test('an endpoint inside an obstacle remains explicitly rejected', () => {
  const w = world();
  w.obstacles.push({ id: 'target-cover', x: 5, z: 0, sx: 2, sz: 2, h: 4 });
  const p = planPath(w, w.start, [5, .35, 0], { dynamic: false });
  assert.equal(p.ok, false); assert.equal(p.expanded, 0);
});
