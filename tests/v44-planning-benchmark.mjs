// Run: runtime/node tests/v44-planning-benchmark.mjs /path/to/v4.3/dist/mission-engine.js
// Reference bytes are provided explicitly; no downloaded or fabricated measurements.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const referencePath = process.argv[2];
if (!referencePath) throw Error('Provide an unchanged v4.3 mission-engine.js for the controlled comparison.');
const currentPath = new URL('../dist/mission-engine.js', import.meta.url);
const opsUrl = new URL('../dist/industrial-operations.js', import.meta.url).href;
const referenceSource = await fs.readFile(referencePath, 'utf8');
const candidateSource = await fs.readFile(currentPath, 'utf8');
const hash = s => createHash('sha256').update(s).digest('hex');
async function load(source, tag) {
  let modified = source.replace(/(['"])\.\/industrial-operations\.js\1/, JSON.stringify(opsUrl));
  const signature = /export function segmentSafe\([\s\S]*?\n\) \{/;
  assert.ok(signature.test(modified), 'known segmentSafe signature for operation counting');
  modified = modified.replace(signature, '$&\n probe.segmentChecks++;');
  modified += `\nconst probe = { segmentChecks: 0 }; export function resetProbe(){ probe.segmentChecks = 0; } export { probe };\n// ${tag}`;
  return import('data:text/javascript;base64,' + Buffer.from(modified).toString('base64'));
}
const reference = await load(referenceSource, 'reference');
const candidate = await load(candidateSource, 'candidate');
const queries = [];
for (const kind of ['warehouse', 'factory']) for (const device of ['robot', 'drone']) {
  const w = candidate.makeWorld(kind, device, null, 'industrial-v1');
  const points = [w.start, ...w.goals.map(g => g.pos)];
  for (const heuristic of ['euclidean', 'grid']) for (const shortcut of [false, true])
    for (let a = 0; a < points.length; a++) for (let b = a + 1; b < points.length; b++)
      queries.push({ kind, device, w, start: points[a], goal: points[b], a, b, options: { heuristic, shortcut, dynamic: false } });
}
// Dynamic frozen snapshots exercise the same query pruning with another collision source.
for (const time of [0, 5, 20]) for (const device of ['robot', 'drone']) {
  const w = candidate.makeWorld('warehouse', device, null, 'industrial-v1');
  for (const heuristic of ['euclidean', 'grid']) for (const goal of w.goals)
    queries.push({ kind: 'warehouse', device, w, start: w.start, goal: goal.pos, target: goal.id, options: { heuristic, shortcut: true, dynamic: true, time } });
}
function run(engine, query) { engine.resetProbe(); const p = engine.planPath(query.w, query.start, query.goal, query.options); return { p, segmentChecks: engine.probe.segmentChecks }; }
const rows = [];
for (const q of queries) {
  const a = run(reference, q), b = run(candidate, q);
  const stable = ({ ms, ...rest }) => rest;
  assert.deepEqual(stable(b.p), stable(a.p), `${q.kind}/${q.device} ${q.a ?? 's'}->${q.b ?? q.target} ${JSON.stringify(q.options)}`);
  rows.push({ kind: q.kind, device: q.device, start: q.start, goal: q.goal, options: q.options, ok: b.p.ok, expanded: b.p.expanded,
    gridLength: b.p.gridLength ?? null, length: b.p.length ?? null, referenceSegmentChecks: a.segmentChecks, candidateSegmentChecks: b.segmentChecks });
}
// Warm up and use whole-suite wall time, alternating order, to avoid mixing render/API costs.
const runSuite = engine => { const start = performance.now(); for (const q of queries) engine.planPath(q.w, q.start, q.goal, q.options); return performance.now() - start; };
runSuite(reference); runSuite(candidate);
const timings = { reference: [], candidate: [] };
for (let i = 0; i < 7; i++) for (const [name, engine] of i % 2 ? [['candidate', candidate], ['reference', reference]] : [['reference', reference], ['candidate', candidate]]) timings[name].push(runSuite(engine));
const median = a => a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
const refChecks = rows.reduce((s,r)=>s+r.referenceSegmentChecks,0), newChecks = rows.reduce((s,r)=>s+r.candidateSegmentChecks,0);
const report = { schema: 'relverify3d.planning-pruning-benchmark.v1', generatedAt: new Date().toISOString(),
  referenceSHA256: hash(referenceSource), candidateSHA256: hash(candidateSource),
  method: 'Identical world, endpoints, heuristic, collision kernel, neighbour ordering and shortcut mode. Strict equality of all planning fields except elapsed time. Whole-suite wall time after warmup, seven repetitions, alternating order. Instrumented total segmentSafe calls, including endpoints, anchors and smoothing.',
  scope: 'Controlled authored static industrial queries and frozen synthetic-person snapshots. Not execution, hardware, perception or safety performance.',
  summary: { queryCount: queries.length, exactEquivalentResults: rows.length, referenceSegmentChecks: refChecks, candidateSegmentChecks: newChecks,
    segmentCheckReductionPercent: (1-newChecks/refChecks)*100, referenceMedianMS: median(timings.reference), candidateMedianMS: median(timings.candidate) }, timings, queries: rows };
await fs.writeFile(new URL('../reports/v4.4-algorithm-benchmark.json', import.meta.url), JSON.stringify(report, null, 2)+'\n');
console.log(JSON.stringify(report.summary, null, 2));
