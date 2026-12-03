import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';

test('shift corrections preserve evidence and original receipts across concurrent edits', {timeout: 65000}, async t => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const storage = mkdtempSync(join(tmpdir(), 'rv414-corrections-'));
  const clock = Date.now();
  const clockModule = `import { mock } from 'node:test';
    mock.timers.enable({apis: ['Date'], now: Number(process.env.QA_CLOCK_MS)});
    process.on('message', time => { mock.timers.setTime(time); process.send(time); });`;
  const server = fork('server/index.mjs', [], {
    execArgv: ['--import', 'data:text/javascript,' + encodeURIComponent(clockModule)],
    env: {...process.env, PORT:String(port), RV_ORIGIN:origin, RV_STORAGE:storage, RV_TEST_MODE:'0', QA_CLOCK_MS:String(clock)},
    stdio: ['ignore','ignore','pipe','ipc'],
  });
  const exited = once(server, 'exit');
  let diagnostics = '', db, adminCookie = '';
  server.stderr.on('data', msg => diagnostics += msg);
  t.after(async () => {
    db?.close();
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGTERM');
    await exited;
    rmSync(storage, {recursive:true, force:true});
  });
  async function call(path, statuses, body, cookie = adminCookie, method = body ? 'POST' : 'GET') {
    const res = await fetch(origin + path, {
      method, headers:{Origin:origin, 'X-RV-Client':'web', Cookie:cookie, ...(body && {'Content-Type':'application/json'})},
      ...(body && {body:JSON.stringify(body)}), signal:AbortSignal.timeout(10000),
    });
    const json = await res.json();
    assert.ok([statuses].flat().includes(res.status), path + ' → ' + res.status + ' ' + JSON.stringify(json.error));
    return {...json, status:res.status, headers:res.headers};
  }
  async function login(account) {
    const {headers} = await call('/api/auth/sign-in/email', 200, account, '');
    return headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  }
  let ready = false;
  for (let i = 0; i < 150 && server.exitCode === null; i++) {
    try { if ((await fetch(origin + '/api/v1/health')).ok) { ready = true; break; } } catch {}
    await pause(80);
  }
  assert.ok(ready, diagnostics);
  const admin = {name:'审核负责人',email:'owner@test.invalid',password:randomUUID()};
  await call('/api/v1/setup', 200, admin);
  adminCookie = await login(admin);
  const project = (await call('/api/v1/projects', 201, {name:'试点线',domain:'warehouse'})).data.id;
  const other = (await call('/api/v1/projects', 201, {name:'另一个项目',domain:'warehouse'})).data.id;
  const url = '/api/v1/projects/' + project, base = url + '/shift-trials';
  db = new DatabaseSync(join(storage,'platform.sqlite'));
  const pilot = {
    id:randomUUID(), name:'合成验收评估', createdAt:new Date(clock).toISOString(),
    run:{id:randomUUID(),engineVersion:'test',geometryHash:'test'},
    capacity:{status:'meets',nominal:{units:10},inputs:{targetUnits:9,shiftMinutes:60}},
  };
  db.prepare('INSERT INTO field_pilots(id,projectId,runId,name,actor,requestKey,fingerprint,createdAt,report) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(pilot.id, project, pilot.run.id, pilot.name, 'fixture', randomUUID(), 'fixture', pilot.createdAt, JSON.stringify(pilot));
  const plan = {pilotId:pilot.id,shiftRef:'QA-001',plannedStart:new Date(clock + 3600000).toISOString(),basis:'nominal',
    baselineUnits:8,baselineSource:'独立排班表',requestKey:randomUUID()};
  const freeze = (await call(base,201,plan)).data;
  const trialUrl = base + '/' + freeze.id, history = trialUrl + '/corrections';
  const actual = {actualUnits:8, availableUnits:12,conditions:'matched',sourceNote:'首版班表',requestKey:randomUUID()};
  const correction = {...actual,actualUnits:9,sourceNote:'核准签收单',reason:'补登一笔交付',expectedVersion:1,requestKey:randomUUID()};
  assert.equal(freeze.actualVersion,0);
  assert.equal((await call(history,409,correction)).error.code,'TRIAL_NOT_CLOSED');
  assert.equal((await call(history,200)).meta.total,0);
  const tick = once(server,'message');
  server.send(Date.parse(freeze.plannedEnd));
  await tick;
  const first = (await call(trialUrl+'/actual',201,actual)).data;
  assert.equal(first.actualVersion,1);
  // Reproduce pre-4.14 rows and historical responses exactly as they were stored.
  db.prepare("UPDATE shift_trials SET record=json_remove(record,'$.actualVersion') WHERE id=?").run(freeze.id);
  db.prepare("UPDATE run_receipts SET response=json_remove(response,'$.actualVersion') WHERE projectId=?").run(project);
  const {actualVersion:closedVersion,...oldClose} = first;
  const {actualVersion:frozenVersion,...oldFreeze} = freeze;
  assert.deepEqual((await call(trialUrl,200)).data,first);
  assert.deepEqual((await call(base,200)).data,[first]);
  const account = {name:'现场修订员',email:'editor@test.invalid',password:randomUUID()};
  const editor = (await call('/api/v1/admin/users',201,account)).data.id;
  const editorCookie = await login(account);
  const permission = value => call(url+'/members',200,{userId:editor,permission:value},adminCookie,'PUT');
  const originalActual = {actual:first.actual,comparison:first.comparison};
  let version2;

  await t.test('an exact ledger reference locates just its shift, using the registration rules and project boundary', async () => {
    const query = ref => '?shiftRef='+encodeURIComponent(ref);
    const found = await call(base+query('  ｑａ－００１  '),200);
    assert.equal(found.meta.total,1); assert.deepEqual(found.data,[first]);
    assert.equal((await call(base+query('QA-001')+'&pilotId='+pilot.id,200)).meta.total,1);
    assert.equal((await call(base+query('QA-001')+'&pilotId=unknown',200)).meta.total,0);
    for (const reference of ['QA-00','QA-%','QA-00_']) assert.equal((await call(base+query(reference),200)).meta.total,0);
    assert.equal((await call('/api/v1/projects/'+other+'/shift-trials'+query('QA-001'),200)).meta.total,0);
    await call(base+query('   '),422); await call(base+query('A'.repeat(101)),422);
  });
  await t.test('validation and membership apply before exposing or accepting evidence',async () => {
    const outside = '/api/v1/projects/'+other+'/shift-trials/'+freeze.id+'/corrections';
    await call(outside,404);
    await call(outside,404,correction);
    await call(history,401,undefined,'');
    await call(history,403,undefined,editorCookie);
    await permission('viewer');
    await call(history,200,undefined,editorCookie);
    await call(history,403,correction,editorCookie);
    await call(history+'?page=0',422);
    for (const version of ['-1','1.5','Infinity','9007199254740992',''])
      await call(history+'?throughVersion='+version,422);
    for (const fields of [{reason:' '},{expectedVersion:0},{sourceNote:' '},{conditions:'changed',deviationNote:''},
      {availableUnits:8},{actualUnits:1.5},{expectedVersion:'1'},{requestKey:'not-a-uuid'},{predictedUnits:10}])
      await call(history,422,{...correction,...fields});
    assert.equal((await call(history,409,{...correction,...actual})).error.code,'CORRECTION_UNCHANGED');
    assert.equal((await call(history,200)).meta.total,0);
  });
  await t.test('same-key repeat is idempotent, snapshots retain authors and judgments, role revocation applies to repeats',async () => {
    await permission('editor');
    const pair = await Promise.all([call(history,[200,201],correction,editorCookie),call(history,[200,201],correction,editorCookie)]);
    assert.deepEqual(pair.map(r => r.status).sort(),[200,201]);
    version2 = pair[0].data;
    assert.deepEqual(pair[1].data,version2);
    assert.equal(version2.actualVersion,2);
    assert.equal(version2.comparison.actualMetTarget,true);
    assert.equal(version2.comparison.modelFalsePass,false);
    assert.equal(first.comparison.actualMetTarget,false);
    assert.equal(first.comparison.modelFalsePass,true);
    assert.equal(version2.actual.recordedBy,editor);
    const [entry] = (await call(history,200)).data;
    assert.deepEqual(entry.before,originalActual);
    assert.deepEqual(entry.after,{actual:version2.actual,comparison:version2.comparison});
    assert.equal(entry.previousVersion,1);
    assert.equal(entry.version,2);
    assert.equal(entry.recordedBy,editor);
    assert.equal(entry.recordedAt,version2.actual.recordedAt);
    assert.equal(entry.reason,correction.reason);
    assert.equal((await call(history,409,{...correction,reason:'不同事由'},editorCookie)).error.code,'IDEMPOTENCY_CONFLICT');
    await permission('viewer');
    await call(history,403,correction,editorCookie);
    await permission('editor');
    assert.deepEqual((await call(trialUrl+'/actual',200,actual)).data,oldClose);
    assert.deepEqual((await call(base,200,plan)).data,oldFreeze);
  });
  let latest;
  await t.test('different submissions on the same version cannot overwrite one another',async () => {
    const revise = units => call(history,[201,409],{...correction,actualUnits:units,expectedVersion:2,requestKey:randomUUID()});
    const results = await Promise.all([revise(10),revise(11)]);
    assert.deepEqual(results.map(r => r.status).sort(),[201,409]);
    assert.equal(results.find(r => r.status===409).error.code,'TRIAL_VERSION_CONFLICT');
    latest = results.find(r => r.status===201).data;
    assert.deepEqual((await call(base,200)).data,[latest]);
    assert.deepEqual((await call(history,200,correction,editorCookie)).data,version2);
    assert.equal((await call(history,200)).meta.total,2);
  });
  await t.test('a failed audit rolls back projection, journal and receipt; the same request can then commit',async () => {
    const body = {...correction, expectedVersion:3, actualUnits:0, availableUnits:0, conditions:'changed',
      deviationNote:'停班', sourceNote:'工时复核', requestKey:randomUUID()};
    db.exec("CREATE TRIGGER test_audit_failure BEFORE INSERT ON audit WHEN NEW.action='shift-trial.correct' BEGIN SELECT RAISE(ABORT,'test-only audit rollback'); END");
    await call(history,500,body);
    db.exec('DROP TRIGGER test_audit_failure');
    assert.deepEqual((await call(trialUrl,200)).data,latest);
    assert.equal((await call(history,200)).meta.total,2);
    assert.equal(db.prepare('SELECT count(*) n FROM run_receipts WHERE requestKey=?').get(body.requestKey).n,0);
    latest = (await call(history,201,body)).data;
    assert.equal(latest.actualVersion,4);
    assert.equal(latest.comparison.demandLimited,true);
    assert.equal(latest.comparison.actualMetTarget,false);
  });
  await t.test('newest-first pagination preserves each transition and project removal cascades',async () => {
    while (latest.actualVersion < 15) {
      const body = {...correction,expectedVersion:latest.actualVersion,sourceNote:'交接单 '+latest.actualVersion,requestKey:randomUUID()};
      latest = (await call(history,201,body)).data;
    }
    const page1 = await call(history,200);
    assert.equal(page1.meta.throughVersion,15);
    const body = {...correction,expectedVersion:15,sourceNote:'新签收单',requestKey:randomUUID()};
    await call(history,201,body);
    const page2 = await call(history+'?page=2&throughVersion='+page1.meta.throughVersion,200);
    assert.equal(page2.meta.total,14);
    assert.equal((await call(history+'?page=2',200)).meta.total,15);
    assert.equal((await call(history+'?throughVersion=999',200)).meta.throughVersion,16);
    assert.deepEqual((await call(history+'?throughVersion=1',200)).data,[]);
    assert.equal(page1.meta.total,14);
    assert.equal(page1.meta.limit,12);
    assert.equal(page1.meta.pages,2);
    assert.equal(page1.data.length,12);
    assert.equal(page2.data.length,2);
    const all = [...page1.data,...page2.data];
    assert.deepEqual(all.map(e => e.version),Array.from({length:14},(_,i) => 15-i));
    for (let i = 1; i < all.length; i++) assert.deepEqual(all[i].after,all[i-1].before);
    assert.deepEqual(all.at(-1).before,originalActual);
    assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='shift-trial.correct' AND projectId=?").get(project).n,15);
    assert.deepEqual((await call(history+'?page=3',200)).data,[]);
    await call(url,200,undefined,adminCookie,'DELETE');
    assert.equal(db.prepare('SELECT count(*) n FROM shift_trial_corrections WHERE projectId=?').get(project).n,0);
  });
});
