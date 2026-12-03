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
import { MISSION_TASKS } from '../dist/mission-catalog.js';

// A test-only preloader advances Date without modifying the machine clock,
// saved plans, timers or the production HTTP contract.
const clockModule = `
  import { mock } from 'node:test';
  mock.timers.enable({apis:['Date'], now:Number(process.env.QA_CLOCK_MS)});
  process.on('message', ({time}) => { mock.timers.setTime(time); process.send({time}); });
`;
test('prospective field trials freeze independent predictions and reconcile delivered units', {timeout:70000}, async t => {
  const storage = mkdtempSync(join(tmpdir(), 'rv413-trial-'));
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const origin = 'http://127.0.0.1:' + port, clock = Date.now();
  const server = fork('server/index.mjs', [], {
    execArgv:['--import', 'data:text/javascript,' + encodeURIComponent(clockModule)],
    env:{...process.env, PORT:String(port), RV_ORIGIN:origin, RV_STORAGE:storage, RV_TEST_MODE:'0', QA_CLOCK_MS:String(clock)},
    stdio:['ignore','ignore','pipe','ipc'],
  });
  const exited = once(server, 'exit');
  let diagnostics = '', cookie, inspector;
  server.stderr.on('data', msg => diagnostics += msg);
  async function advance(time) {
    const tick = once(server, 'message');
    server.send({time});
    assert.equal((await tick)[0].time,time);
  }
  async function call(path, status, body, auth = cookie, method = body ? 'POST' : 'GET') {
    const res = await fetch(origin + path, {
      method, headers:{Origin:origin,'X-RV-Client':'web',...(auth ? {Cookie:auth} : {}), ...(body ? {'Content-Type':'application/json'} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(10000),
    });
    const json=await res.json();
    assert.ok([status].flat().includes(res.status), path + ': ' + res.status + ' ' + JSON.stringify(json.error));
    return {data:json.data,meta:json.meta,code:json.error?.code,status:res.status,headers:res.headers};
  }
  async function login(user) {
    const response=await call('/api/auth/sign-in/email',200,user,'');
    return response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
  }
  try {
    let up=false;
    for(let i=0;i<150 && server.exitCode===null;i++) {
      try { if ((await fetch(origin+'/api/v1/health')).ok) {up=true;break;} } catch {}
      await pause(100);
    }
    assert.ok(up,diagnostics);
    const user={name:'班组负责人 QA',email:'trial@test.invalid',password:randomUUID()};
    await call('/api/v1/setup',200,user);
    cookie=await login(user);
    const project=(await call('/api/v1/projects',201,{name:'班次验收线',domain:'warehouse'})).data.id;
    const other=(await call('/api/v1/projects',201,{name:'厂区二',domain:'warehouse'})).data.id;
    const prefix='/api/v1/projects/'+project, base=prefix+'/shift-trials', outside='/api/v1/projects/'+other+'/shift-trials';
    const task=MISSION_TASKS.find(t => t.id==='wh-crossdock-merge');
    const run=(await call(prefix+'/runs',202,{name:task.title,config:task.config})).data.id;
    let status;
    for(let i=0;i<120;i++) {
      status=(await call('/api/v1/runs/'+run+'?view=comparison',200)).data.status;
      if (!['queued','running'].includes(status)) break;
      await pause(100);
    }
    assert.equal(status,'completed');
    const inputs={mode:'repeat',shiftMinutes:480,reserveMinutes:45,unitsPerOrder:4,targetUnits:680,resetSeconds:45,delayPercent:20};
    const archive=async opts=>(await call(prefix+'/field-pilots',201,{name:'早班工单',runId:run,requestKey:randomUUID(),inputs:{...inputs,...opts}})).data;
    const pilot=await archive({});
    const period=clock+3600000;
    const plan={pilotId:pilot.id,shiftRef:'Ａ-001',plannedStart:new Date(period).toISOString(),basis:'nominal',
      baselineUnits:610,baselineSource:'独立排班表 · 合成 QA 数据',requestKey:randomUUID()};
    const result={actualUnits:590,availableUnits:800,conditions:'matched',sourceNote:'合成班次台账 QA',requestKey:randomUUID()};
    inspector=new DatabaseSync(join(storage,'platform.sqlite'));
    const count=action=>inspector.prepare('SELECT count(*) n FROM audit WHERE projectId=? AND action=?').get(project,action).n;
    let frozen, second, third, viewer, member;

    await t.test('only future, valid, same-project, qualified frozen predictions are accepted',async()=>{
      const incomplete=await archive({resetSeconds:null});
      for(const plannedStart of ['2026-02-30T12:00:00Z','2030-01-10T08:00:00','9999-12-31T23:59:59Z','9999-12-31T23:59:59-08:00',new Date(clock).toISOString()])
        await call(base,422,{...plan,plannedStart});
      for(const body of [{predictedUnits:10},{targetUnits:2},{baselineUnits:-1},{baselineUnits:1.5},{baselineSource:' '},{pilotId:incomplete.id}])
        await call(base,422,{...plan,...body});
      await call(base,401,plan,'');
      await call(outside,404,plan);
      const sent=await Promise.all([call(base,[200,201],plan),call(base,[200,201],plan)]);
      assert.deepEqual(sent.map(x=>x.status).sort(),[200,201]);
      frozen=sent[0].data;
      assert.deepEqual(frozen,sent[1].data);
      assert.equal(frozen.shiftRef,'A-001');assert.equal(frozen.predictedUnits,680);
      assert.equal(frozen.status,'frozen');assert.equal(frozen.actual,null);
      assert.equal(frozen.plannedEnd,new Date(period+8*3600000).toISOString());
      await call(base,409,{...plan,shiftRef:'a-001',requestKey:randomUUID()});
      await call(base,409,{...plan,baselineUnits:612});
      assert.equal(count('shift-trial.freeze'),1);
      assert.equal((await call(outside,200)).meta.total,0);
      assert.deepEqual((await call(base+'?pilotId='+pilot.id,200)).data,[frozen]);
      assert.equal((await call(base+'?pilotId=other',200)).meta.total,0);
      await call(outside+'/'+frozen.id,404);
      await call(outside+'/'+frozen.id+'/actual',404,result);
      second=(await call(base,201,{...plan,basis:'conservative',shiftRef:'B-002',requestKey:randomUUID()})).data;
      third=(await call(base,201,{...plan,shiftRef:'C-003',requestKey:randomUUID()})).data;
      assert.equal(second.predictedUnits,568);
      assert.equal((await call(base+'?page=2',200)).data.length,0);
      await call(base+'?page=0',422);
    });
    await t.test('viewers can inspect accessible plans but cannot freeze/close, and revocation applies on read',async()=>{
      const credentials={name:'交接员 QA',email:'trial-view@test.invalid',password:randomUUID()};
      member=(await call('/api/v1/admin/users',201,credentials)).data.id;
      viewer=await login(credentials);
      await call(base,403,undefined,viewer);
      await call(prefix+'/members',200,{userId:member,permission:'viewer'},cookie,'PUT');
      assert.equal((await call(base+'/'+frozen.id,200,undefined,viewer)).data.id,frozen.id);
      await call(base,403,plan,viewer);
      await call(base+'/'+frozen.id+'/actual',403,result,viewer);
      await call(prefix+'/members/'+member,200,undefined,cookie,'DELETE');
      await call(base+'/'+frozen.id,403,undefined,viewer);
    });
    await t.test('reconciliation rejects early submissions and only counts valid paired whole-shift evidence',async()=>{
      await advance(Date.parse(frozen.plannedEnd)-1);
      const path=base+'/'+frozen.id+'/actual';
      assert.equal((await call(path,409,result)).code,'SHIFT_NOT_ENDED');
      assert.equal((await call(base+'/'+frozen.id,200)).data.status,'frozen');
      await advance(Date.parse(frozen.plannedEnd));
      for(const fields of [{actualUnits:-1},{actualUnits:1.1},{sourceNote:' '},{availableUnits:589},{availableUnits:null},{availableUnits:undefined},{conditions:'changed',deviationNote:' '},{actualMetTarget:true}])
        await call(path,422,{...result,...fields});
      const sent=await Promise.all([call(path,[200,201],result),call(path,[200,201],result)]);
      assert.deepEqual(sent.map(x=>x.status).sort(),[200,201]);
      const closed=sent[0].data;
      assert.deepEqual(closed,sent[1].data);
      assert.equal(closed.actual.recordedAt,closed.plannedEnd);assert.equal(closed.status,'closed');
      assert.deepEqual(closed.comparison,{modelErrorUnits:90,baselineErrorUnits:20,modelAbsErrorUnits:90,baselineAbsErrorUnits:20,
        modelFalsePass:true,baselineFalsePass:false,actualMetTarget:false,demandLimited:false});
      assert.equal(count('shift-trial.close'),1);
      assert.deepEqual((await call(base+'/'+frozen.id,200)).data,closed);
      assert.deepEqual((await call(base,200,plan)).data,frozen);
      await call(path,409,{...result,actualUnits:591});
      await call(path,409,{...result,requestKey:randomUUID()});
      const unmet=(await call(base+'/'+second.id+'/actual',201,{...result,actualUnits:0,availableUnits:900,
        conditions:'changed',deviationNote:'临时停机',requestKey:randomUUID()})).data;
      assert.equal(unmet.comparison.modelAbsErrorUnits,568);assert.equal(unmet.comparison.modelFalsePass,false);
      assert.equal(unmet.comparison.demandLimited,false);assert.equal(unmet.actual.deviationNote,'临时停机');
      const depleted=(await call(base+'/'+third.id+'/actual',201,{...result,actualUnits:680,availableUnits:680,requestKey:randomUUID()})).data;
      assert.equal(depleted.comparison.actualMetTarget,true);assert.equal(depleted.comparison.demandLimited,true);
    });
    await t.test('insufficient demand and zero workloads remain recorded even when delivery target is missed',async()=>{
      for (const [i,actualUnits,availableUnits] of [[0,1,400],[1,300,300],[2,0,0]]) {
        const frozen=(await call(base,201,{...plan,plannedStart:new Date(clock+(20+i*24)*3600000).toISOString(),shiftRef:'稀疏班-'+i,requestKey:randomUUID()})).data;
        await advance(Date.parse(frozen.plannedEnd));
        const closed=(await call(base+'/'+frozen.id+'/actual',201,{...result,actualUnits,availableUnits,requestKey:randomUUID()})).data;
        assert.equal(closed.comparison.demandLimited,true);assert.equal(closed.comparison.actualMetTarget,false);
      }
      await call(prefix,200,undefined,cookie,'DELETE');
      assert.equal(inspector.prepare('SELECT count(*) n FROM shift_trials WHERE projectId=?').get(project).n,0);
    });
  } finally {
    inspector?.close();
    if(server.exitCode===null && server.signalCode===null) server.kill('SIGTERM');
    await exited;
    rmSync(storage,{recursive:true,force:true});
  }
});
