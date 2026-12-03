// Run from any directory: runtime/node reports/v4.4-replay-benchmark.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { prepareReplay, replayStateAt } from '../dist/replay.js';

const result = {
  world: { start: [0, 0, 0], goals: [{ id: 'T1', pos: [3, 0, 0] }] },
  metrics: { status: 'completed' },
  trajectory: Array.from({ length: 20000 }, (_, i) => ({ t: i / 5, pos: [i / 100, 0, 0], targetId: 'T1', distance: i / 100 })),
  events: Array.from({ length: 400 }, (_, i) => ({ t: i * 10, text: String(i) })),
  telemetry: Array.from({ length: 4000 }, (_, i) => ({ t: i, clearance: 0.5 })),
};
const start = performance.now(), frames = prepareReplay(result), prepareMS = performance.now() - start;
function reference(time) {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].t <= time) i++;
  const p = frames[i];
  return { ...p,
    target: p.targetId ? result.world.goals.find(g => g.id === p.targetId) || null : null,
    status: time >= frames.at(-1).t ? result.metrics.status : 'paused',
    log: result.events.filter(e => e.t <= p.t),
    minClearance: p.minClearance ?? result.telemetry.filter(v => v.t <= p.t).at(-1)?.clearance ?? Infinity,
    ended: time >= frames.at(-1).t,
  };
}
let seed = 137;
const times = Array.from({ length: 1000 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32 * 3999.8;
});
for (const t of times)
  if (JSON.stringify(reference(t)) !== JSON.stringify(replayStateAt(result, frames, t))) throw Error('state mismatch');
for (let i = 0; i < 200; i++) { reference(times[i]); replayStateAt(result, frames, times[i]); }
let sink = 0;
function bench(fn) {
  const t = performance.now();
  for (const v of times) { const s = fn(v); sink += s.t + s.log.length; }
  return performance.now() - t;
}
const referenceMS = [], indexedMS = [];
for (let n = 0; n < 5; n++) {
  if (n % 2) { indexedMS.push(bench(t => replayStateAt(result, frames, t))); referenceMS.push(bench(reference)); }
  else { referenceMS.push(bench(reference)); indexedMS.push(bench(t => replayStateAt(result, frames, t))); }
}
const median = a => [...a].sort((a, b) => a - b)[Math.floor(a.length / 2)];
const report = {
  schema: 'relverify3d.replay-benchmark.v1', generatedAt: new Date().toISOString(), runtime: process.version, arch: process.arch,
  sourceSHA256: createHash('sha256').update(readFileSync(new URL('../dist/replay.js', import.meta.url))).digest('hex'),
  scope: 'CPU-only replay lookup on immutable synthetic persisted records; not planning, rendering FPS, real robot performance or full-platform latency.',
  method: { frames: 20000, events: 400, telemetry: 4000, seeks: 1000, seed: 137, randomBackwardAndForward: true, equivalentStates: 1000, repetitions: 5, alternatingOrder: true, warmup: 200 },
  prepareMS, referenceMS, indexedMS, referenceMedianMS: median(referenceMS), indexedMedianMS: median(indexedMS),
  speedRatio: median(referenceMS) / median(indexedMS), sink,
};
writeFileSync(new URL('v4.4-replay-benchmark.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
