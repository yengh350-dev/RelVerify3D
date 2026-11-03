import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { makeWorld, clearance, dynamicAt, segmentSafe, Mission, DEVICES } from '../dist/mission-engine.js';
import { projectClearanceSegment } from '../dist/spatial-metrics.js';
import * as THREE from 'three';
import { buildIndustrialEnvironment } from '../dist/industrial-environment.js';
import { buildIndustrialActor, buildIndustrialWorker } from '../dist/industrial-actors.js';
import { MissionView } from '../dist/mission-view.js';
import { EngineeringMaterials } from '../dist/scene-materials.js';

test('legacy geometry stays unchanged when the layout field is absent', () => {
  for (const kind of ['warehouse', 'factory']) {
    const old = makeWorld(kind, 'robot');
    assert.deepEqual(old, makeWorld(kind, 'robot', null, 'legacy'));
    assert.equal(old.layout, 'legacy');
    assert.deepEqual(old.size, kind === 'warehouse' ? [24, 18] : [30, 22]);
    assert.equal(old.obstacles.length, kind === 'warehouse' ? 8 : 4);
    assert.equal(old.goals.length, 3);
    assert.equal(old.height, 14);
  }
  assert.throws(() => makeWorld('campus', 'car', null, 'industrial-v1'));
  assert.throws(() => makeWorld('warehouse', 'robot', null, 'unknown-layout'));
});

test('industrial layouts contain bounded real obstacles, free task points and a free dynamic aisle', () => {
  for (const kind of ['warehouse', 'factory']) {
    const world = makeWorld(kind, 'robot', null, 'industrial-v1');
    assert.equal(world.obstacles.length, kind === 'warehouse' ? 18 : 16);
    assert.equal(world.goals.length, 5);
    assert.equal(world.zones.length, 5);
    assert.equal(new Set(world.obstacles.map(o => o.id)).size, world.obstacles.length);
    assert.ok(clearance(world, world.start, 'robot', 0, false) > 0.12);
    for (const o of world.obstacles) {
      assert.ok(Math.abs(o.x) + o.sx / 2 <= world.size[0] / 2, o.id + ' x');
      assert.ok(Math.abs(o.z) + o.sz / 2 <= world.size[1] / 2, o.id + ' z');
      assert.ok(o.h > 0 && o.h < world.height, o.id + ' y');
    }
    for (const g of world.goals)
      assert.ok(clearance(world, g.pos, 'robot', 0, false) >= 0.12, g.id);
    for (let t = 0; t < 40; t += 0.1) {
      const p = dynamicAt(world, t);
      for (const o of world.obstacles) {
        const d = Math.hypot(Math.max(Math.abs(p[0] - o.x) - o.sx / 2, 0), Math.max(Math.abs(p[2] - o.z) - o.sz / 2, 0));
        assert.ok(d > world.dynamic.radius, kind + ' actor intersects ' + o.id);
      }
    }
  }
});

test('industrial worker height participates in drone clearance, segments and measurement', () => {
  const world = makeWorld('warehouse', 'drone', null, 'industrial-v1');
  assert.equal(world.dynamic.height, 1.8);
  assert.equal(world.dynamic.radius, 0.42);
  const position = [0, 2.5, -1.5];
  const withWorker = clearance(world, position, 'drone', 0, true);
  assert.ok(withWorker < 0.12, 'flight over the worker head must be rejected');
  assert.equal(segmentSafe(world, position, position, 'drone', 0, 0.12, true), false);
  const measured = projectClearanceSegment(world, position, DEVICES.drone.radius, 0, dynamicAt);
  assert.ok(Math.abs(measured.distance - withWorker) < 1e-9);
  const legacy = makeWorld('warehouse', 'drone');
  assert.equal(legacy.dynamic.height, undefined);
});

test('industrial architectural instances do not introduce unmodelled obstacles inside the navigation volume', () => {
  for (const [kind, layout] of [['warehouse', 'industrial-v1'], ['factory', 'industrial-v1'], ['workcell', 'legacy'], ['solar', 'legacy']]) {
    const world = makeWorld(kind, undefined, null, layout);
    const geometries = new Map(), materials = new Map();
    const view = { content: new THREE.Group(), camera: new THREE.PerspectiveCamera(), materials: {
      geometries, materials,
      boxGeometry(x, y, z) { const key = [x, y, z].join(':'); if (!geometries.has(key)) geometries.set(key, new THREE.BoxGeometry(x, y, z)); return geometries.get(key); },
      mat(color, metalness, roughness) { const key = [color, metalness, roughness].join(':'); if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, metalness, roughness })); return materials.get(key); },
      decal() { return new THREE.MeshStandardMaterial(); },
    } };
    const environment = buildIndustrialEnvironment(view, world);
    environment.setCutaway(false);
    view.content.updateMatrixWorld(true);
    let inspected = 0;
    view.content.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
        const matrix = mesh.matrixWorld.clone();
        if (mesh.isInstancedMesh) { const local = new THREE.Matrix4(); mesh.getMatrixAt(i, local); matrix.multiply(local); }
        const box = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
        const entersPlan = box.min.x < world.size[0] / 2 - 1e-5 && box.max.x > -world.size[0] / 2 + 1e-5 && box.min.z < world.size[1] / 2 - 1e-5 && box.max.z > -world.size[1] / 2 + 1e-5;
        const overheadMinimum = kind === 'workcell' ? 3 : world.height + 0.9;
        assert.ok(!entersPlan || box.max.y <= 0.051 || box.min.y >= overheadMinimum, `${kind} unmodelled architectural obstruction: ${JSON.stringify(box)}`);
        inspected++;
      }
    });
    assert.ok(inspected > 100, kind);
    environment.setCutaway(true);
    assert.equal(environment.roofGroup.visible, false);
    environment.setCutaway(false);
    assert.equal(environment.roofGroup.visible, true);
    environment.dispose();
  }
});

test('industrial AMR and animated PPE worker geometry fit their declared planning bounds', () => {
  const materials = Object.create(EngineeringMaterials.prototype);
  Object.assign(materials, { materials: new Map(), geometries: new Map(), decal: () => new THREE.MeshStandardMaterial() });
  const view = Object.create(MissionView.prototype);
  Object.assign(view, { materials, world: makeWorld('warehouse', 'robot', null, 'industrial-v1'), actor: new THREE.Group(), dynamic: new THREE.Group(), parts: {} });
  assert.equal(buildIndustrialActor(view, 'robot'), true);
  assert.equal(buildIndustrialWorker(view), true);
  const inspect = (group, radius, height) => {
    group.updateMatrixWorld(true);
    group.traverse(mesh => {
      if (!mesh.isMesh) return;
      const vertices = mesh.geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld);
        assert.ok(Math.hypot(point.x, point.z) <= radius + 1e-5, `Horizontal envelope: ${Math.hypot(point.x, point.z)} > ${radius}`);
        assert.ok(point.y >= -1e-5 && point.y <= height + 1e-5, `Height: ${point.y} outside 0..${height}`);
      }
    });
  };
  for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 18) {
    view.parts.amrWheels.forEach(w => w.rotation.z = phase);
    view.parts.legs.forEach((leg, i) => leg.rotation.x = Math.sin(phase + i * Math.PI) * 0.25);
    view.parts.workerArms.forEach((arm, i) => arm.rotation.x = -Math.sin(phase + i * Math.PI) * 0.2);
    inspect(view.actor, DEVICES.robot.radius, DEVICES.robot.height);
    inspect(view.dynamic, view.world.dynamic.radius, view.world.dynamic.height);
  }
});

for (const kind of ['warehouse', 'factory']) {
  test(`${kind} industrial robot completes all five operational tasks for every supported geometric ordering`, () => {
    for (const ordering of ['euclidean', 'exact', 'optimal']) {
      const world = makeWorld(kind, 'robot', null, 'industrial-v1');
      world.dynamic.enabled = false;
      const mission = new Mission(world, { ordering, speed: 1, margin: 0.12 });
      mission.start();
      for (let i = 0; i < 7202 && mission.status === 'running'; i++) mission.tick(0.05);
      assert.equal(mission.status, 'completed', ordering);
      assert.equal(mission.completed.length, 5, ordering);
      assert.equal(mission.collisions, 0, ordering);
      assert.ok(mission.minClearance >= 0.12 - 1e-6, ordering);
    }
  });
  test(`${kind} industrial drone uses a bounded 3D search lattice and completes the operational route`, () => {
    const world = makeWorld(kind, 'drone', null, 'industrial-v1');
    world.dynamic.enabled = false;
    assert.equal(world.gridResolution, 0.8);
    for (const goal of world.goals) assert.ok(clearance(world, goal.pos, 'drone', 0, false) >= 0.12);
    const mission = new Mission(world, { ordering: 'optimal', speed: 1, margin: 0.12 });
    mission.start();
    for (let i = 0; i < 7202 && mission.status === 'running'; i++) mission.tick(0.05);
    assert.equal(mission.status, 'completed');
    assert.equal(mission.completed.length, 5);
    assert.equal(mission.collisions, 0);
    assert.ok(mission.minClearance >= 0.12 - 1e-6);
  });
}

test('industrial layout version is validated, persisted and executed by the actual API worker', async () => {
  const port = 4417, base = `http://localhost:${port}`;
  const storage = mkdtempSync(join(tmpdir(), 'rv-industrial-api-'));
  const child = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, PORT: String(port), RV_ORIGIN: base, RV_STORAGE: storage, RV_TEST_MODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; child.stdout.on('data', b => log += b); child.stderr.on('data', b => log += b);
  const call = async (path, method = 'GET', body) => {
    const r = await fetch(base + '/api/v1' + path, { method, headers: { Origin: base, 'X-RV-Client': 'web', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) { try { ready = (await call('/health')).status === 200; } catch {} if (ready) break; await delay(100); }
    assert.ok(ready, log);
    const project = await call('/projects', 'POST', { name: 'Industrial layout QA', domain: 'warehouse' });
    assert.equal(project.status, 201, log);
    const pid = project.body.data.id;
    const config = { domain: 'warehouse', device: 'robot', ordering: 'euclidean', speed: 1, margin: 0.12, dynamic: false };
    const legacy = await call(`/projects/${pid}/scenarios`, 'POST', { name: 'Legacy remains legacy', config });
    assert.equal(legacy.status, 201); assert.equal(legacy.body.data.config.layout, 'legacy');
    const industrial = { ...config, layout: 'industrial-v1' };
    const outerGoal = { id: 'T1', name: 'Industrial-only coordinate', pos: [17, 0.35, -11] };
    assert.equal((await call(`/projects/${pid}/scenarios`, 'POST', { name: 'Expanded floor', config: { ...industrial, goals: [outerGoal] } })).status, 201);
    assert.equal((await call(`/projects/${pid}/scenarios`, 'POST', { name: 'Invalid legacy coordinate', config: { ...config, goals: [outerGoal] } })).status, 422);
    const unsupported = await call(`/projects/${pid}/runs`, 'POST', { config: { ...industrial, domain: 'solar', device: 'drone' } });
    assert.equal(unsupported.status, 422); assert.equal(unsupported.body.error.code, 'UNSUPPORTED_LAYOUT');
    const submitted = await call(`/projects/${pid}/runs`, 'POST', { name: 'Industrial execution', config: industrial });
    assert.equal(submitted.status, 202);
    let run;
    for (let i = 0; i < 200; i++) { run = (await call('/runs/' + submitted.body.data.id)).body.data; if (!['queued', 'running'].includes(run.status)) break; await delay(100); }
    assert.equal(run.status, 'completed', JSON.stringify(run.error));
    assert.equal(run.config.layout, 'industrial-v1');
    assert.equal(run.result.world.layout, 'industrial-v1');
    assert.deepEqual(run.result.world.size, [42, 30]);
    assert.equal(run.result.world.zones.length, 5);
    assert.equal(run.result.metrics.completed.length, 5);
    assert.match(run.result.world.geometryHash, /^[0-9a-f]{64}$/);
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode === null) await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(3000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
    rmSync(storage, { recursive: true, force: true });
  }
});
