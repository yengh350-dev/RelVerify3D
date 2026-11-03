import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { benchmark } from '../dist/engine.js';
import { makeWorld, Mission } from '../dist/mission-engine.js';

// Deliberately writes a new protocol-versioned report, preserving historical evidence.
const relation = [];
for (const kind of ['living', 'office', 'warehouse']) {
  const report = await benchmark({ episodes: 120, budget: 4, seed: 2026, kind });
  relation.push(report);
  console.log(kind, JSON.stringify(report.summary.map(({strategy, acceptance, selectiveAccuracy}) => ({strategy, acceptance, selectiveAccuracy}))));
}
const navigation = [];
for (const ordering of ['euclidean', 'exact', 'optimal']) {
  const world = makeWorld('warehouse', 'robot');
  world.dynamic.enabled = false;
  const mission = new Mission(world, { ordering, margin: 0.12, speed: 1 });
  mission.start();
  for (let i = 0; i < 12000 && !['completed', 'failed', 'blocked'].includes(mission.status); i++) mission.tick(0.05);
  navigation.push({ ordering, result: mission.export().result });
}
const engines = {};
for (const file of ['dist/engine.js', 'dist/mission-engine.js'])
  engines[file] = createHash('sha256').update(await readFile(new URL('../' + file, import.meta.url))).digest('hex');
const report = {
  createdAt: new Date().toISOString(), engines,
  scope: 'Controlled synthetic observation model and deterministic warehouse kinematics; no real sensors, hardware, learned VLM or physical dynamics.',
  limitations: [
    'Relations use perfect known-instance association; selective accuracy concerns accepted answers only and must be read with acceptance.',
    'No method advantage is assumed. Fixed seed families and three template scenes are not an external generalization benchmark.',
    'Navigation covers one default warehouse task only. Wall-clock planning cost depends on the machine and load.',
  ],
  relation, navigation,
};
await writeFile(new URL('../reports/v4.1-evidence-benchmark.json', import.meta.url), JSON.stringify(report, null, 2));
console.log('navigation', JSON.stringify(navigation));
