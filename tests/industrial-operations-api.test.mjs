import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { analyzeRun, compareRuns } from '../dist/experiment-analysis.js';
import { configuredWorld } from '../dist/scenario-config.js';
import { prepareReplay, replayStateAt } from '../dist/replay.js';

test('industrial rules survive API validation, worker execution, evidence analysis and replay', { timeout: 60000 }, async () => {
  const port = 4423, base = `http://localhost:${port}`, storage = mkdtempSync(join(tmpdir(), 'rv-operations-api-'));
  const child = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, PORT: String(port), RV_ORIGIN: base, RV_STORAGE: storage, RV_TEST_MODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; child.stdout.on('data', data => log += data); child.stderr.on('data', data => log += data);
  const call = async (path, method = 'GET', data) => {
    const response = await fetch(base + '/api/v1' + path, { method,
      headers: { Origin: base, 'X-RV-Client': 'web', ...(data ? { 'Content-Type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined });
    return { status: response.status, body: await response.json() };
  };
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) { try { ready = (await call('/health')).status === 200; } catch {} if (ready) break; await delay(100); }
    assert.ok(ready, log);
    const created = await call('/projects', 'POST', { name: 'Industrial operations QA', domain: 'warehouse' });
    assert.equal(created.status, 201);
    const projectId = created.body.data.id;
    const config = { domain: 'warehouse', device: 'robot', layout: 'industrial-v1', operationProfile: 'maintenance',
      ordering: 'optimal', speed: 1, margin: .12, dynamic: false };
    const unsupported = await call(`/projects/${projectId}/scenarios`, 'POST', { name: 'invalid', config: { ...config, layout: 'legacy' } });
    assert.equal(unsupported.status, 422); assert.equal(unsupported.body.error.code, 'UNSUPPORTED_OPERATION_PROFILE');
    const badGoal = await call(`/projects/${projectId}/runs`, 'POST', { config: { ...config, goals: [{ id: 'T1', name: 'Inside maintenance', pos: [3,.35,-8] }] } });
    assert.equal(badGoal.status, 422);
    const scenario = await call(`/projects/${projectId}/scenarios`, 'POST', { name: 'Maintenance scenario', config });
    assert.equal(scenario.status, 201);
    assert.equal((await call('/scenarios/' + scenario.body.data.id)).body.data.config.operationProfile, 'maintenance');
    const preflight = await call('/simulation/preflight', 'POST', { config });
    assert.equal(preflight.status, 200, JSON.stringify(preflight.body));
    assert.equal(preflight.body.data.source, 'server-preflight-worker');
    assert.equal(preflight.body.data.valid, true);
    assert.equal(preflight.body.data.summary.keepoutZones, 1);
    assert.equal(preflight.body.data.summary.serviceSeconds, 21);
    assert.equal(preflight.body.data.tasks.length, 5);
    const runs = [];
    for (const profile of ['shift', 'maintenance']) {
      const submitted = await call(`/projects/${projectId}/runs`, 'POST', { name: profile, config: { ...config, operationProfile: profile } });
      assert.equal(submitted.status, 202, JSON.stringify(submitted.body));
      let run;
      for (let i = 0; i < 300; i++) { run = (await call('/runs/' + submitted.body.data.id)).body.data;
        if (!['queued', 'running'].includes(run.status)) break; await delay(100); }
      assert.equal(run.status, 'completed', JSON.stringify(run.error));
      assert.equal(run.result.metrics.status, 'completed');
      assert.equal(run.result.world.operations.profile, profile);
      assert.equal(run.result.metrics.completed.length, 5);
      assert.ok(Math.abs(run.result.metrics.serviceTime_s - 21) < 1e-6);
      assert.equal(run.result.metrics.zoneViolationCount, 0);
      assert.equal(run.result.metrics.zoneViolationTime_s, 0);
      assert.equal(analyzeRun(run).eligible, true, JSON.stringify(analyzeRun(run)));
      assert.ok(run.result.world.obstacles.length >= 18);
      const hash = createHash('sha256');
      for (const file of run.result.engineSources) hash.update(file).update(readFileSync(new URL('../dist/' + file, import.meta.url)));
      assert.equal(run.result.engineVersion, hash.digest('hex'));
      const serviceFrame = run.result.trajectory.find(frame => frame.operationPhase === 'service');
      assert.ok(serviceFrame && serviceFrame.targetId && serviceFrame.serviceRemaining_s > 0);
      const replay = replayStateAt(run.result, prepareReplay(run.result), serviceFrame.t);
      assert.equal(replay.target.id, serviceFrame.targetId);
      assert.equal(replay.serviceRemaining_s, serviceFrame.serviceRemaining_s);
      assert.equal(replay.operationPhase, 'service');
      const replayWorld = configuredWorld(run.config, null, run.result.world);
      assert.deepEqual(replayWorld.operations, run.result.world.operations);
      assert.deepEqual(replayWorld.obstacles, run.result.world.obstacles);
      runs.push(run);
    }
    assert.notEqual(runs[0].result.world.geometryHash, runs[1].result.world.geometryHash);
    assert.notEqual(runs[0].result.metrics.distance, runs[1].result.metrics.distance, 'maintenance must affect default route');
    assert.equal(compareRuns(runs).ranked, false, 'different operating conditions cannot support algorithm ranking');
    assert.ok(compareRuns(runs).differences.some(d => d.field === 'operationProfile'));
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode === null) await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(3000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
    rmSync(storage, { recursive: true, force: true });
  }
});
