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

test('project review API protects projects, validates its query, and rejects an obsolete CSV before sending bytes', {timeout:55000}, async t=>{
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const origin='http://127.0.0.1:'+port, dir=mkdtempSync(join(tmpdir(),'rv415-review-api-'));
  const server=fork('server/index.mjs',[],{env:{...process.env,PORT:String(port),RV_ORIGIN:origin,RV_STORAGE:dir,RV_TEST_MODE:'0'},stdio:['ignore','ignore','pipe','ipc']});
  const stopped=once(server,'exit');
  let db, diagnostics='';
  server.stderr.on('data',chunk=>{diagnostics+=chunk;});
  t.after(async()=>{
    db?.close();
    if (server.exitCode===null && !server.signalCode) server.kill('SIGTERM');
    await stopped;
    rmSync(dir,{recursive:true,force:true});
  });
  let ready=false;
  for(let n=0;n<120 && server.exitCode===null;n++) {
    try {if ((await fetch(origin+'/api/v1/health')).ok) {ready=true;break;}} catch {}
    await pause(80);
  }
  assert.ok(ready,diagnostics);
  async function request(path,status,cookie='',body,method=body?'POST':'GET') {
    const r=await fetch(origin+path,{method,signal:AbortSignal.timeout(10000),
      headers:{Origin:origin,'X-RV-Client':'web',Cookie:cookie,...(body&&{'Content-Type':'application/json'})},
      ...(body&&{body:JSON.stringify(body)})});
    if(r.status!==status) assert.fail(path+' -> '+r.status+' '+await r.text());
    return r;
  }
  async function login(account) {
    const res=await request('/api/auth/sign-in/email',200,'',{email:account.email,password:account.password});
    return res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  }
  const admin={name:'QA 负责人',email:'supervisor@example.test',password:randomUUID()};
  await request('/api/v1/setup',200,'',admin);
  const owner=await login(admin);
  const pr=(await (await request('/api/v1/projects',201,owner,{name:'A线',domain:'warehouse'})).json()).data;
  const account={name:'QA 复核员',email:'reviewer@example.test',password:randomUUID()};
  const viewer=(await (await request('/api/v1/admin/users',201,owner,account)).json()).data;
  const reader=await login(account), project='/api/v1/projects/'+pr.id;
  const page=project+'/shift-trial-review', csv=page+'.csv';
  await t.test('new downloads and drill-down enforce membership even when their scope is empty',async()=>{
    for(const path of [page,csv]) {
      await request(path,401); await request(path,403,reader);
      await request('/api/v1/projects/unknown/'+path.split('/').at(-1),404,owner);
    }
    await request(project+'/members',200,owner,{userId:viewer.id,permission:'viewer'},'PUT');
    for(const suffix of ['?cohort=arbitrary','?cohort=constructor','?pilotId=','?unsafe=on']) {
      await request(page+suffix,422,reader); await request(csv+suffix,422,reader);
    }
    for(const suffix of ['?page=0','?page=1.5','?page=1000001']) await request(page+suffix,422,reader);
    await request(csv+'?page=2',422,reader);
  });
  const scoped='?cohort=modelFalsePass&pilotId=pilot-a';
  const first=(await (await request(page+scoped,200,reader)).json());
  assert.deepEqual(first.data,[]);assert.equal(first.meta.total,0);
  assert.ok(first.meta.snapshot);assert.equal(first.meta.cohort,'modelFalsePass');
  const anchored=scoped+'&snapshot='+encodeURIComponent(first.meta.snapshot);
  const emptyCsv=await request(csv+anchored,200,reader);
  assert.match(emptyCsv.headers.get('Content-Type'),/text\/csv/);
  assert.equal((await emptyCsv.text()).trim().split(/\r?\n/).length,1);
  db=new DatabaseSync(join(dir,'platform.sqlite'));
  const time=new Date().toISOString();
  db.prepare('INSERT INTO field_pilots(id,projectId,runId,name,actor,requestKey,fingerprint,createdAt,report) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('pilot-a',pr.id,'qa','复核','qa',randomUUID(),'hash',time,'{}');
  const shift={id:'shift-a',pilotId:'pilot-a',projectId:pr.id,shiftRef:'A-001',status:'closed',createdAt:time,
    plannedEnd:time, predictedUnits:50,baselineUnits:45,targetUnits:50,
    actual:{actualUnits:0,availableUnits:100,conditions:'matched',sourceNote:'取样 QA'},
    comparison:{modelErrorUnits:50,baselineErrorUnits:45,demandLimited:false}};
  db.prepare('INSERT INTO shift_trials(id,projectId,pilotId,shiftRef,createdAt,status,record) VALUES(?,?,?,?,?,?,?)')
    .run(shift.id,pr.id,shift.pilotId,shift.shiftRef,time,shift.status,JSON.stringify(shift));
  await t.test('writes invalidate displayed scope and an authorized viewer can reopen the new version',async()=>{
    for(const path of [page,csv]) {
      const old=await request(path+anchored,409,reader);
      assert.deepEqual((await old.json()).error.code,'REVIEW_SNAPSHOT_STALE');
      assert.equal(old.headers.get('Content-Disposition'),null);
    }
    const current=await (await request(page+scoped,200,reader)).json();
    assert.deepEqual(current.data,[{...shift,actualVersion:1}]);
    const same=scoped+'&snapshot='+encodeURIComponent(current.meta.snapshot);
    const download=await request(csv+same,200,reader);
    const rows=(await download.text()).trimEnd().split(/\r?\n/);
    assert.equal(rows.length,2);
    assert.ok(rows[1].endsWith(',"'+current.meta.asOf+'",50'));
    await request(project+'/members/'+viewer.id,200,owner,undefined,'DELETE');
    await request(csv+same,403,reader);await request(page+same,403,reader);
  });
});
