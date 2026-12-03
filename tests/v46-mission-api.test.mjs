import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {analyzeRun} from '../dist/experiment-analysis.js';

test('signed-in API saves, preflights, executes and projects all published mission templates', {timeout:120000}, async () => {
  const probe = createServer();
  probe.listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();
  await new Promise(resolve=>probe.close(resolve));
  const base='http://127.0.0.1:'+port;
  const storage=await mkdtemp(join(tmpdir(),'rv46-missions-api-'));
  const child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:storage,RV_TEST_MODE:'0'},stdio:['ignore','ignore','pipe']});
  const exited=once(child,'exit');
  let stderr='',cookie='';
  child.stderr.on('data',bytes=>{stderr+=bytes});
  async function request(path,status,body) {
    const response=await fetch(base+path,{method:body?'POST':'GET',
      headers:{Origin:base,'X-RV-Client':'web',...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
    const payload=await response.json();
    assert.equal(response.status,status,path+' '+JSON.stringify(payload.error||{}));
    return {data:payload.data,headers:response.headers};
  }
  try {
    let ready=false;
    for(let i=0;i<100 && child.exitCode===null;i++) {
      try {if((await fetch(base+'/api/v1/health',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break;}} catch {}
      await delay(200);
    }
    assert.ok(ready,stderr);
    const credentials={name:'Local QA',email:'workflow@qa.invalid',password:'RelVerify-QA-local-2026!'};
    await request('/api/v1/setup',200,credentials);
    const login=await request('/api/auth/sign-in/email',200,credentials);
    cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
    assert.ok(cookie);
    const {data:project}=await request('/api/v1/projects',201,{name:'Task catalog audit',domain:'warehouse'});
    const paths='/api/v1/projects/'+project.id;
    const pending=[];
    for (const task of MISSION_TASKS) {
      const config={...task.config,templateId:task.id};
      const {data:scenario}=await request(paths+'/scenarios',201,{name:task.title,config});
      assert.deepEqual(scenario.config,config,task.id);
      const {data:audit}=await request('/api/v1/simulation/preflight',200,{config:scenario.config});
      assert.ok(audit.valid,task.id);
      assert.deepEqual(audit.tasks.map(g=>[g.id,g.after,g.action]),config.goals.map(g=>[g.id,g.after,g.action]));
      const {data:run}=await request(paths+'/runs',202,{name:task.title,scenarioId:scenario.id});
      pending.push({id:run.id,config,scenarioId:scenario.id});
    }
    for (const record of pending) {
      const path='/api/v1/runs/'+record.id;
      const until=Date.now()+30000;
      let reduced;
      do {
        reduced=(await request(path+'?view=comparison',200)).data;
        if (!['queued','running'].includes(reduced.status)) break;
        assert.ok(Date.now()<until,record.config.templateId);
        await delay(600);
      } while(true);
      assert.equal(reduced.status,'completed',record.config.templateId+': '+reduced.error);
      const {data:full}=await request(path,200);
      assert.equal(full.scenarioId,record.scenarioId);
      assert.deepEqual(full.config,record.config);
      assert.deepEqual(full.result.world.goals,record.config.goals);
      assert.ok(full.result.trajectory.length>1);
      assert.equal(reduced.result.trajectory,undefined);
      assert.deepEqual(reduced.result.world,full.result.world);
      assert.deepEqual(reduced.result.metrics,full.result.metrics);
      assert.deepEqual(analyzeRun(reduced),analyzeRun(full));
      assert.equal(full.result.metrics.status,'completed');
    }
    const template=MISSION_TASKS[0].config;
    const cycle=structuredClone(template);cycle.goals[0].after=['T4'];
    const wrongFacility={...template,facility:'parcel-depot'};
    const forbiddenAction=structuredClone(template);forbiddenAction.goals[0].action='pick';
    for(const invalid of [cycle,wrongFacility,forbiddenAction])
      await request(paths+'/scenarios',422,{name:'invalid workflow',config:invalid});
  } finally {
    if (child.exitCode===null && child.signalCode===null) child.kill('SIGTERM');
    await exited; await rm(storage,{recursive:true,force:true});
  }
});
