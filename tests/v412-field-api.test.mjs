import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { MISSION_TASKS } from '../dist/mission-catalog.js';

test('authenticated field pilot uses official runs, isolates projects and archives immutable retryable reports', {timeout:120000}, async () => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const storage = await mkdtemp(join(tmpdir(), 'rv412-field-api-'));
  const child = spawn(process.execPath, ['server/index.mjs'], {
    env:{...process.env, PORT:String(port), RV_ORIGIN:origin, RV_STORAGE:storage, RV_TEST_MODE:'0'},
    stdio:['ignore', 'ignore', 'pipe'],
  });
  const stopped = once(child, 'exit');
  let diagnostics = '';
  child.stderr.on('data', chunk => { diagnostics += chunk; });

  async function api(path, status, {body, cookie, method} = {}) {
    const response = await fetch(origin + path, {
      method:method || (body ? 'POST' : 'GET'),
      headers:{Origin:origin, 'X-RV-Client':'web', ...(cookie ? {Cookie:cookie} : {}), ...(body ? {'Content-Type':'application/json'} : {})},
      body:body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(15000),
    });
    const json = await response.json();
    assert.ok([status].flat().includes(response.status), path + ': ' + response.status + ' ' + JSON.stringify(json.error));
    return {...json, headers:response.headers, status:response.status};
  }
  const login = async body => {
    const response = await api('/api/auth/sign-in/email', 200, {body});
    return response.headers.getSetCookie().map(row => row.split(';')[0]).join('; ');
  };
  try {
    let ready = false;
    for (let i=0; i<180 && child.exitCode===null; i++) {
      try { if ((await fetch(origin+'/api/v1/health', {signal:AbortSignal.timeout(1000)})).ok) {ready=true; break;} } catch {}
      await pause(200);
    }
    assert.ok(ready, diagnostics);
    const credentials = {name:'试点管理员', email:'pilot-owner@test.invalid', password:randomUUID()};
    await api('/api/v1/setup', 200, {body:credentials});
    const owner = await login(credentials);
    const admin = (path, status=200, body, method) => api('/api/v1'+path, status, {body, method, cookie:owner});
    const p = (await admin('/projects', 201, {name:'越库试点',domain:'warehouse'})).data;
    const q = (await admin('/projects', 201, {name:'另一个试点',domain:'warehouse'})).data;
    const prefix = '/projects/'+p.id, archive = prefix+'/field-pilots';
    const cfg = MISSION_TASKS.find(t => t.id==='wh-crossdock-merge').config;
    const run = (await admin(prefix+'/runs', 202, {name:'四站越库', config:cfg})).data;
    let record;
    const deadline = Date.now() + 45000;
    do {
      record=(await admin('/runs/'+run.id+'?view=comparison')).data;
      if (!['queued','running'].includes(record.status)) break;
      await pause(100);
    } while (Date.now()<deadline);
    assert.equal(record.status,'completed',record.error);
    const sourceList=await admin(prefix+'/pilot-runs?runId='+run.id);
    assert.deepEqual(sourceList.data.map(r=>r.id),[run.id]);
    assert.equal(sourceList.meta.total,1);
    assert.equal(sourceList.data[0].result,undefined);
    await admin(prefix+'/pilot-runs?page=0',422);
    await admin(archive+'?page=-1',422);

    const inputs = {mode:'repeat',shiftMinutes:480,reserveMinutes:45,unitsPerOrder:4,targetUnits:680,resetSeconds:45,delayPercent:20};
    const proposal = {name:'越库线早班',runId:run.id,inputs};
    const preview = async body => (await admin(archive+'/preview',200,body)).data;
    const estimated = await preview(proposal);
    assert.equal(estimated.id,null);
    assert.equal(estimated.capacity.status,'sensitive');
    assert.equal(estimated.capacity.nominal.units,680);
    assert.equal(estimated.capacity.conservative.units,568);
    assert.equal(estimated.field.status,'empty');
    assert.equal(estimated.run.geometryHash,record.result.world.geometryHash);
    assert.equal(estimated.run.engineVersion,record.result.engineVersion);
    assert.deepEqual(estimated.run.config,cfg);
    assert.equal((await preview({...proposal,inputs:{...inputs,resetSeconds:null}})).capacity.status,'needs-reset');
    assert.equal((await admin(archive)).meta.total,0);
    const samples=[{orderSeconds:125,resetSeconds:50},{orderSeconds:119,resetSeconds:55}];
    const measured={...proposal,samples,sourceNote:'自动验收的假设计时，两行；不属于现场测量'};
    await admin(archive+'/preview',422,{...measured,sourceNote:'  '});
    await admin(archive+'/preview',422,{...proposal,inputs:{...inputs,reserveMinutes:900}});
    await admin(archive+'/preview',422,{...measured,samples:Array(51).fill(samples[0])});
    const badClock=await preview({...measured,samples:[{orderSeconds:1,resetSeconds:50}]});
    assert.equal(badClock.field.status,'unavailable');assert.equal(badClock.field.slowCase,null);
    assert.equal((await preview({...measured,samples:[{orderSeconds:125}]})).field.status,'missing-reset');
    const qbase='/projects/'+q.id;
    assert.equal((await admin(qbase+'/pilot-runs?runId='+run.id)).data.length,0);
    await admin(qbase+'/field-pilots/preview',404,proposal);
    await admin(archive,422,measured);
    const body={...measured,requestKey:randomUUID()};
    const replies=await Promise.all([admin(archive,[200,201],body),admin(archive,[200,201],body)]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,201]);
    const saved=replies[0].data;
    assert.deepEqual(saved,replies[1].data);
    assert.equal(saved.field.status,'observed');assert.equal(saved.field.slowCase.units,580);
    assert.equal(saved.field.count,2);assert.ok(saved.id);
    await admin(archive,409,{...body,inputs:{...inputs,targetUnits:800}});
    assert.equal((await admin(archive)).meta.total,1);
    assert.deepEqual((await admin(archive+'/'+saved.id)).data,saved);
    assert.equal((await admin(qbase+'/field-pilots')).meta.total,0);
    await admin(qbase+'/field-pilots/'+saved.id,404);
    await api('/api/v1'+archive,401);
    await api('/api/v1'+archive,401,{body});
    const viewer={name:'现场观察员',email:'pilot-viewer@test.invalid',password:randomUUID()};
    const member=(await admin('/admin/users',201,viewer)).data;
    const visitor=await login(viewer);
    const visit=(path,status,body)=>api('/api/v1'+path,status,{body,cookie:visitor});
    await visit(archive,403);
    await visit(archive+'/'+saved.id,403);
    await admin(prefix+'/members',200,{userId:member.id,permission:'viewer'},'PUT');
    await visit(archive,403,body);
    await visit(archive+'/preview',403,measured);
    assert.deepEqual((await visit(archive+'/'+saved.id,200)).data,saved);
    await admin(prefix+'/members/'+member.id,200,undefined,'DELETE');
    await visit(archive+'/'+saved.id,403);
  } finally {
    if(child.exitCode===null && child.signalCode===null) child.kill('SIGTERM');
    await stopped;
    await rm(storage,{recursive:true,force:true});
  }
});
