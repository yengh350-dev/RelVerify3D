import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeWorld, DEVICES, dynamicAt } from '../dist/mission-engine.js';
import { applyIndustrialOperations } from '../dist/industrial-operations.js';
import { buildOperationalLayers, buildIndustrialKeepout, operationalSelection } from '../dist/industrial-operations-view.js';
import { workerMotionFromSamples, buildIndustrialWorker } from '../dist/industrial-actors.js';
import { MissionView } from '../dist/mission-view.js';
import { EngineeringMaterials } from '../dist/scene-materials.js';

function viewFor(world) {
  const materials = Object.create(EngineeringMaterials.prototype);
  Object.assign(materials, { materials: new Map(), geometries: new Map(), textures: [], decal: () => new THREE.MeshStandardMaterial() });
  const view = Object.create(MissionView.prototype);
  Object.assign(view, { materials, world, content: new THREE.Group(), hitObjects: [], dynamic: new THREE.Group(), parts: {} });
  return view;
}

test('legacy/baseline scenes have no invisible operational layer or changed fixture geometry', () => {
  const world = makeWorld('warehouse'), view = viewFor(world);
  assert.equal(buildOperationalLayers(view, world), null);
  assert.equal(view.content.children.length, 0);
  const parent = new THREE.Group();
  assert.equal(buildIndustrialKeepout(view, world.obstacles[0], parent), false);
  assert.equal(parent.children.length, 0);
});

for (const kind of ['warehouse', 'factory']) {
  test(`${kind} rules have selectable measured footprints, bounded paint and optional exact exclusion volume`, () => {
    const world = applyIndustrialOperations(makeWorld(kind, 'robot', null, 'industrial-v1'), 'maintenance');
    const view = viewFor(world), layers = buildOperationalLayers(view, world);
    assert.equal(layers.zoneObjects.size, world.operations.zones.length);
    let draws = 0, paintInstances = 0;
    for (const zone of world.operations.zones) {
      const group = layers.zoneObjects.get(zone.id), info = operationalSelection(world, zone.id);
      assert.equal(group.userData.entity.id, zone.id);
      assert.equal(info.operation.speedLimit, zone.speedLimit ?? null);
      assert.deepEqual(info.size, [zone.size[0], 0, zone.size[1]]);
      assert.equal(info.operation.researchOnly, true);
      group.updateMatrixWorld(true);
      group.traverse(mesh => {
        if (!mesh.isMesh) return;
        draws++;
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
          const m = mesh.matrixWorld.clone();
          if (mesh.isInstancedMesh) { const local = new THREE.Matrix4(); mesh.getMatrixAt(i, local); m.multiply(local); paintInstances++; }
          const b = mesh.geometry.boundingBox.clone().applyMatrix4(m);
          assert.ok(b.min.y >= .025 && b.max.y <= .05, 'rule paint must remain flush, never a fictitious wall');
          for (const [axis, j] of [['x', 0], ['z', 1]]) {
            assert.ok(b.min[axis] >= zone.center[j] - zone.size[j] / 2 - 1e-6);
            assert.ok(b.max[axis] <= zone.center[j] + zone.size[j] / 2 + 1e-6);
          }
        }
      });
    }
    assert.ok(draws <= 15, `rule overlays consume ${draws} draws`);
    assert.ok(paintInstances > 24, 'markings should be instanced instead of drawn separately');
    const volume = layers.volumes.get('MAINTENANCE');
    assert.equal(volume.visible, false);
    layers.highlight('MAINTENANCE', true); assert.equal(volume.visible, true);
    const bounds = new THREE.Box3().setFromObject(volume);
    assert.ok(Math.abs(bounds.max.y - world.height) < 1e-6);
    layers.highlight('CROSSING', true); assert.equal(volume.visible, false);
    layers.setVisible(false); assert.equal(layers.group.visible, false);
    assert.equal(world.obstacles.some(o => o.operationalKeepout), true, 'hiding annotations must not disable exclusion rules');
  });

  test(`${kind} maintenance cones and barricades fit inside the actual reserved footprint`, () => {
    const world = applyIndustrialOperations(makeWorld(kind, 'robot', null, 'industrial-v1'), 'maintenance');
    const obstacle = world.obstacles.find(o => o.operationalKeepout), view = viewFor(world), parent = new THREE.Group();
    assert.equal(buildIndustrialKeepout(view, obstacle, parent), true);
    parent.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(parent);
    assert.ok(box.min.x >= obstacle.x - obstacle.sx / 2);
    assert.ok(box.max.x <= obstacle.x + obstacle.sx / 2);
    assert.ok(box.min.z >= obstacle.z - obstacle.sz / 2);
    assert.ok(box.max.z <= obstacle.z + obstacle.sz / 2);
    assert.ok(box.min.y >= -1e-6 && box.max.y < 1, 'realistic low barricade, not a full-height solid cuboid');
    const info = operationalSelection(world, obstacle.id);
    assert.equal(info.planningBounds.max[1], world.height, 'reserved height is independent of visible barricade height');
    assert.match(info.source, /禁入体积参与路径与包络检查/);
  });
}

test('worker faces trajectory, stops walking in place, and keeps finite frame-independent animation', () => {
  const stopped = workerMotionFromSamples([1, 0, 2], [1, 0, 2], 10);
  assert.equal(stopped.heading, null);
  assert.ok(stopped.legAngles.every(value => value === 0));
  assert.ok(stopped.armAngles.every(value => value === 0));
  const right = workerMotionFromSamples([0, 0, 0], [.04, 0, 0], .8);
  const left = workerMotionFromSamples([.04, 0, 0], [0, 0, 0], .8);
  assert.equal(right.heading, Math.PI / 2); assert.equal(left.heading, -Math.PI / 2);
  assert.deepEqual(right, workerMotionFromSamples([0, 0, 0], [.04, 0, 0], .8));
  assert.ok(right.legAngles.every(value => Math.abs(value) <= .25));
});

test('task status in the scene follows recorded evidence without inventing a historical replay target', () => {
  const view = Object.create(MissionView.prototype);
  view.labels = ['T1', 'T2'].map(id => ({ goalId: id, baseText: id + ' · 任务',
    el: { setAttribute() {} } }));
  view.goalMarkers = new Map(view.labels.map(label => [label.goalId,
    { material: { color: new THREE.Color() } }]));
  view.updateGoalMarkers({ completed: ['T1'], operationPhase: 'service', serviceRemaining_s: 3.2 });
  assert.match(view.labels[0].fullText, /已完成/);
  assert.equal(view.labels[1].fullText, 'T2 · 任务', 'historical result without a target must not invent one');
  view.updateGoalMarkers({ completed: ['T1'], targetId: 'T2', operationPhase: 'service', serviceRemaining_s: 3.2 });
  assert.equal(view.labels[1].compactText, 'T2 · 作业 3.2 s');
  view.updateGoalMarkers({ completed: ['T1', 'T2'], targetId: 'T2', operationPhase: 'complete' });
  assert.equal(view.labels[1].compactText, 'T2 · 已完成');
  view.updateGoalMarkers({ completed: [], operationPhase: 'transit' });
  assert.equal(view.labels[1].compactText, 'T2');
});

test('detailed PPE stays in the declared dynamic body envelope during the actual sampled gait', () => {
  const world = applyIndustrialOperations(makeWorld('warehouse', 'robot', null, 'industrial-v1'), 'shift');
  const view = viewFor(world); assert.equal(buildIndustrialWorker(view), true);
  for (let t = 0; t < 20; t += .31) {
    const motion = workerMotionFromSamples(dynamicAt(world, t - .02), dynamicAt(world, t + .02), t);
    view.parts.legs.forEach((leg, i) => leg.rotation.x = motion.legAngles[i]);
    view.parts.workerArms.forEach((arm, i) => arm.rotation.x = motion.armAngles[i]);
    view.dynamic.rotation.y = motion.heading ?? 0; view.dynamic.updateMatrixWorld(true);
    view.dynamic.traverse(mesh => {
      if (!mesh.isMesh) return;
      const vertices = mesh.geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld);
        assert.ok(Math.hypot(point.x, point.z) <= world.dynamic.radius + 1e-5);
        assert.ok(point.y >= -1e-5 && point.y <= world.dynamic.height + 1e-5);
      }
    });
  }
});
