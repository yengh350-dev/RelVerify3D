/** Run with runtime/node tests/industrial-planning-benchmark.mjs.
 * Deterministic algorithmic counts are primary; local wall time is descriptive.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makeWorld, planPath, Mission, METRIC_VERSION } from '../dist/mission-engine.js';
import { applyIndustrialOperations } from '../dist/industrial-operations.js';

const sha = path => createHash('sha256').update(readFileSync(new URL(path, import.meta.url))).digest('hex');
const median = values => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
const ablation = [];
for (const kind of ['warehouse', 'factory']) for (const device of ['robot', 'drone']) {
  const w = makeWorld(kind, device, null, 'industrial-v1'); w.dynamic.enabled = false;
  const points = [w.start, ...w.goals.map(g => g.pos)];
  for (let i = 0; i < points.length - 1; i++) for (let j = i + 1; j < points.length; j++) {
    const run = heuristic => planPath(w, points[i], points[j], { dynamic: false, shortcut: false, heuristic });
    // Warm both branches, then alternate their order to reduce order/JIT bias.
    run('euclidean'); run('grid');
    const times = { euclidean: [], grid: [] }, latest = {};
    for (let repeat = 0; repeat < 5; repeat++) {
      for (const h of repeat % 2 ? ['grid', 'euclidean'] : ['euclidean', 'grid']) {
        latest[h] = run(h); times[h].push(latest[h].ms);
      }
    }
    const a = latest.euclidean, b = latest.grid;
    if (!a.ok || !b.ok || Math.abs(a.gridLength - b.gridLength) > 1e-8)
      throw new Error(`${kind}/${device}/${i}->${j}: grid objective differs`);
    ablation.push({ kind, device, startIndex: i, goalIndex: j, start: points[i], goal: points[j],
      reference: { heuristic: 'euclidean', gridLength: a.gridLength, expanded: a.expanded, medianMS: median(times.euclidean) },
      candidate: { heuristic: 'grid', gridLength: b.gridLength, expanded: b.expanded, medianMS: median(times.grid) } });
  }
}
const missions = [];
for (const kind of ['warehouse', 'factory']) for (const profile of ['baseline', 'shift', 'maintenance']) for (const device of ['robot', 'drone']) {
  const w = applyIndustrialOperations(makeWorld(kind, device, null, 'industrial-v1'), profile);
  w.dynamic.enabled = device === 'robot';
  const m = new Mission(w, { ordering: 'optimal', speed: 1, margin: .12 }); m.start();
  for (let ticks = 0; ticks < 7202 && m.status === 'running'; ticks++) m.tick(.05);
  const result = m.export().result;
  missions.push({ kind, profile, device, dynamic: w.dynamic.enabled, ordering: 'optimal',
    step_s: .05, margin_m: .12, actorMaximumSpeed_mps: w.dynamic.route?.maxSpeed ?? w.dynamic.route.span * .32,
    geometrySHA256: createHash('sha256').update(JSON.stringify({ size: w.size, start: w.start, goals: w.goals, obstacles: w.obstacles, operations: w.operations, dynamic: w.dynamic })).digest('hex'),
    ...result, valid: result.status === 'completed' && result.completed.length === 5 && result.collisions === 0 && result.minSweptClearance >= .12 - 1e-8 && result.zoneViolationCount === 0,
    events: m.log, telemetry: m.telemetry });
}
const referenceNodes = ablation.reduce((sum, r) => sum + r.reference.expanded, 0);
const candidateNodes = ablation.reduce((sum, r) => sum + r.candidate.expanded, 0);
const report = {
  schema: 'relverify3d.industrial-algorithm-benchmark.v1', generatedAt: new Date().toISOString(),
  engineSHA256: sha('../dist/mission-engine.js'), operationsSHA256: sha('../dist/industrial-operations.js'), metricVersion: METRIC_VERSION,
  scope: 'Authored metric geometry and known synthetic actor trajectories. Not a hardware, perception, physics, official BARN, or safety-certification benchmark.',
  method: '60 unordered start/goal pairs over industrial warehouse/factory, robot/drone. Identical static geometry, grid, exact collision kernel, no path smoothing. Only heuristic changes. Five timed repetitions after warmup, alternating order. Grid objective equivalence checked for every pair.',
  interpretation: 'Expanded-node reduction is deterministic on this fixed suite. Median timings depend on machine/load. Baseline and operational missions differ in constraints, actor speed, dwell and controller, so their completion time/distance is NOT an isolated algorithm gain.',
  summary: { pairCount: ablation.length, equalGridObjectives: ablation.length,
    referenceExpanded: referenceNodes, candidateExpanded: candidateNodes,
    expandedReductionPercent: 100 * (1 - candidateNodes / referenceNodes),
    sumReferenceMedianMS: ablation.reduce((sum, r) => sum + r.reference.medianMS, 0),
    sumCandidateMedianMS: ablation.reduce((sum, r) => sum + r.candidate.medianMS, 0),
    missionCount: missions.length, validMissions: missions.filter(m => m.valid).length,
    zeroZoneViolations: missions.every(m => m.zoneViolationCount === 0),
    serviceDuration_s: 'Operational profiles: 21 s total (4 + 6 + 5 + 4 + 2); baseline: 0 s' },
  ablation, missions,
};
writeFileSync(new URL('../reports/v4.3-industrial-algorithm-benchmark.json', import.meta.url), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.summary, null, 2));
if (report.summary.validMissions !== missions.length) process.exitCode = 1;
