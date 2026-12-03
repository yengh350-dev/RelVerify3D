import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { createSceneResources } from '../dist/scene-resources.js';

const warehouse = { domain: 'warehouse', layout: 'industrial-v1', device: 'robot', ordering: 'euclidean', margin: 0.12, speed: 1 };
const barn = { domain: 'barn', device: 'robot', mapId: 5, ordering: 'learned', margin: 0.02, speed: 1 };
const map = { id: 5, width: 30, height: 64, resolution: 0.15, cylinders: [], cells: Array(30 * 64).fill(0) };

test('procedural scenes perform zero dataset reads', async () => {
  const requests = [];
  const resources = createSceneResources(file => { requests.push(file); throw Error('offline'); });
  for (const domain of ['warehouse', 'factory', 'campus', 'workcell', 'solar'])
    assert.deepEqual(await resources.load({ ...warehouse, domain }), { map: null, model: null });
  await assert.rejects(resources.load({ ...warehouse, ordering: 'learned' }), { code: 'UNSUPPORTED_ORDERING' });
  assert.deepEqual(requests, []);
});

test('concurrent BARN previews, replay and preflight share the atlas without reading weights', async () => {
  const requests = [];
  const resources = createSceneResources(async file => {
    requests.push(file);
    if (file !== 'barn-maps.json') throw Error('no weights');
    return { maps: [map] };
  });
  const [preview, replay, catalog] = await Promise.all([
    resources.load({ ...barn, ordering: 'optimal' }),
    resources.load(barn, { geometryOnly: true }),
    resources.maps(),
  ]);
  assert.equal(preview.map, map);
  assert.equal(replay.model, null);
  assert.deepEqual(catalog, [map]);
  assert.deepEqual(requests, ['barn-maps.json']);
  await assert.rejects(resources.load({ ...barn, mapId: 99, ordering: 'exact' }), { code: 'MAP_NOT_INSTALLED', status: 422 });
});

test('failed downloads retry just the failing asset and never substitute a different strategy', async () => {
  let atlasReads = 0, modelReads = 0;
  const realModel = JSON.parse(await readFile(new URL('../dist/data/cost-model.json', import.meta.url)));
  const resources = createSceneResources(async file => {
    if (file === 'barn-maps.json') {
      if (++atlasReads === 1) return {};
      return { maps: [map] };
    }
    if (++modelReads === 1) throw Error('offline');
    return realModel;
  });
  await assert.rejects(resources.maps(), { code: 'SCENE_RESOURCE_UNAVAILABLE' });
  await assert.rejects(resources.load(barn), /学习成本模型读取失败/);
  const [first, second] = await Promise.all([resources.load(barn), resources.load(barn)]);
  assert.equal(first.model, realModel);
  assert.equal(second.map, map);
  assert.equal(atlasReads, 2);
  assert.equal(modelReads, 2);
});

function runWorker(root, name, config) {
  const workerData = name === 'worker.mjs' ? { config } : config;
  return new Promise((resolve, reject) => {
    const worker = new Worker(join(root, 'server', name), { workerData, execArgv: [] });
    worker.on('message', message => {
      if (message.error) reject(Error(message.error));
      if (message.result) resolve(message.result);
    });
    worker.once('error', reject);
    worker.once('exit', code => reject(Error('worker exited before result: ' + code)));
  });
}

test('isolated CPU workers run warehouse jobs without either BARN file and reject missing BARN inputs precisely', { timeout: 20000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rv-scene-data-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all([mkdir(join(root, 'dist/data'), { recursive: true }), mkdir(join(root, 'server'))]);
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  const files = ['server/worker.mjs', 'server/preflight-worker.mjs', 'server/scene-resources.mjs',
    'dist/scene-resources.js', 'dist/replay-signature.js', 'dist/mission-engine.js', 'dist/industrial-operations.js',
    'dist/scenario-config.js', 'dist/scene-preflight.js', 'dist/itinerary-audit.js', 'dist/route-envelope.js', 'dist/section-barrier.js', 'dist/station-accuracy.js'];
  await Promise.all(files.map(file => copyFile(new URL('../' + file, import.meta.url), join(root, file))));
  const job = await runWorker(root, 'worker.mjs', warehouse);
  assert.equal(job.costModelHash, null);
  assert.ok(job.trajectory.length > 1);
  assert.ok(job.trajectory.at(-1).completed.length > 0);
  await assert.rejects(runWorker(root, 'worker.mjs', barn), /BARN.*读取失败/);
  await writeFile(join(root, 'dist/data/barn-maps.json'), JSON.stringify({ maps: [map] }));
  await assert.rejects(runWorker(root, 'worker.mjs', { ...barn, ordering: 'exact', mapId: 99 }), /地图未安装/);
  await assert.rejects(runWorker(root, 'worker.mjs', barn), /学习成本模型读取失败/);
  const [geometric, preflight] = await Promise.all([
    runWorker(root, 'worker.mjs', { ...barn, ordering: 'exact' }),
    runWorker(root, 'preflight-worker.mjs', barn),
  ]);
  assert.equal(geometric.costModelHash, null);
  assert.equal(geometric.trajectory.at(-1).completed.length, 3);
  assert.equal(preflight.source, 'server-preflight-worker');
});

test('shipped BARN map and learned model still produce a complete CPU run', async () => {
  const run = await runWorker(join(import.meta.dirname, '..'), 'worker.mjs', { ...barn, mapId: 0 });
  const realModel = JSON.parse(await readFile(new URL('../dist/data/cost-model.json', import.meta.url)));
  const expected = createHash('sha256').update(JSON.stringify(realModel), 'utf8').digest('hex');
  assert.equal(run.costModelHash, expected);
  assert.equal(run.metrics.status, 'completed');
  assert.deepEqual(run.metrics.completed.toSorted(), ['T1', 'T2', 'T3']);
  assert.ok(run.world.obstacles.length > 0);
});

test('invalid learned weights and normalizers are rejected before use', async () => {
  const realModel = JSON.parse(await readFile(new URL('../dist/data/cost-model.json', import.meta.url)));
  for (const damage of [
    m => { m.mean[0] = null; },
    m => { m.std[0] = 0; },
    m => { m.std[0] = Number.MIN_VALUE; },
    m => { m.weights[0][0].pop(); },
    m => { m.weights[3][0][0] = '3'; },
    m => { m.weights[4][0][0] = Infinity; },
    m => { m.weights[0][0][0] = Number.MAX_VALUE; },
    m => { m.architecture[0] = 10; },
  ]) {
    const damaged = structuredClone(realModel);
    damage(damaged);
    const resources = createSceneResources(file => file === 'barn-maps.json' ? { maps: [map] } : damaged);
    await assert.rejects(resources.load(barn), { status: 503, code: 'SCENE_RESOURCE_UNAVAILABLE' });
  }
});
