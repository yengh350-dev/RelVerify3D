import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { FACILITIES, configuredWorld, validateWorkflow } from '../dist/scenario-config.js';
import { DOMAINS, Mission, optimalGoalOrder } from '../dist/mission-engine.js';
import { inspectScene } from '../dist/scene-preflight.js';
import { sceneResources } from '../server/scene-resources.mjs';

function execute(config) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../server/worker.mjs', import.meta.url), {workerData:{config},execArgv:[]});
    worker.on('message', m => {
      if (m.type === 'result') resolve(m.result);
      if (m.type === 'error') reject(Error(m.error));
    });
    worker.on('error', reject);
    worker.once('exit', code => {if (code) reject(Error('Worker exit '+code));});
  });
}

test('every published mission runs through the CPU worker with its advertised conditions', async t => {
  assert.ok(MISSION_TASKS.length >= 32);
  assert.equal(new Set(MISSION_TASKS.map(p=>p.id)).size, MISSION_TASKS.length);
  assert.equal(new Set(MISSION_TASKS.map(p=>JSON.stringify(p.config))).size, MISSION_TASKS.length);
  for (const task of MISSION_TASKS) await t.test(task.id, async () => {
    const config = task.config, {map} = await sceneResources.load(config);
    const world = configuredWorld(config,map);
    const audit = inspectScene(world,{margin:config.margin});
    assert.ok(audit.valid, JSON.stringify(audit.checks.filter(c => c.status==='fail')));
    const result = await execute(config), m = result.metrics;
    assert.equal(m.status, 'completed');
    assert.equal(m.completed.length, config.goals.length);
    assert.ok(result.trajectory.length > 1);
    assert.deepEqual(result.world.goals,config.goals);
    for (const id of m.completed) for (const parent of world.goals.find(g => g.id===id).after || []) {
      const before=m.completed.indexOf(parent);
      assert.ok(before>=0 && before<m.completed.indexOf(id));
    }
    if (config.device==='arm') {
      assert.equal(m.collisionChecksModelled, false);
      for (const [action,kind] of [['pick','attach'],['place','release']])
        assert.equal(result.events.filter(e=>e.kind===kind).length, config.goals.filter(g=>g.action===action).length);
      if (task.id === 'wc-inhand-inspection') {
        for (const id of ['T2','T3'])
          assert.ok(result.trajectory.some(f=>f.carrying && f.targetId===id && f.armPhaseName==='保持检验姿态'));
      }

    } else {
      assert.ok(m.minClearance >= config.margin-1e-6 && m.collisions===0);
      assert.equal(m.zoneViolationCount,0);
    }
    if (['pv-crossing-return','cp-counterflow'].includes(task.id)) {
      const control = (await execute({...config,dynamic:false})).metrics;
      assert.equal(control.status,'completed');
      assert.ok(control.minClearance >= config.margin-1e-6);
    }
  });
});

test('facilities change collidable and selectable equipment and preserve replay geometry', () => {
  for (const [facility,spec] of Object.entries(FACILITIES)) {
    for (const device of DOMAINS[spec.domain].devices) {
      const config={domain:spec.domain, layout:spec.layout,device,facility};
      const world=configuredWorld(config);
      const base=configuredWorld({...config,facility:undefined});
      assert.notDeepEqual(world.obstacles,base.obstacles);
      assert.equal(new Set(world.obstacles.map(o=>o.id)).size,world.obstacles.length);
      assert.ok(inspectScene(world).valid,facility+' '+device);
      assert.deepEqual(configuredWorld(config,null,base).obstacles,base.obstacles);
    }
  }
  assert.throws(()=>configuredWorld({domain:'solar',device:'drone',facility:'metrology'}),{code:'INVALID_FACILITY'});
});

test('partial-order optimum matches exhaustive feasible tours on an open plane', () => {
  const world=configuredWorld({domain:'factory',device:'robot'});
  world.obstacles=[]; world.dynamic.enabled=false; world.start=[0,.35,0];
  const goal=(id,x,z,after)=>({id,name:id,pos:[x,.35,z],after});
  world.goals=[goal('A',6,0,[]),goal('B',.5,0,['A']),goal('C',0,4,[]),goal('D',3,1,['B','C'])];
  const length=order => order.reduce((sum,g,i)=>sum+Math.hypot(g.pos[0]-(order[i-1]?.pos[0]||0),g.pos[2]-(order[i-1]?.pos[2]||0)),0);
  function enumerate(prefix, rest) {
    if (!rest.length) return [prefix];
    return rest.filter(g=>g.after.every(id=>prefix.some(p=>p.id===id))).flatMap(g=>enumerate([...prefix,g],rest.filter(other=>other!==g)));
  }
  const best=enumerate([],world.goals).sort((a,b)=>length(a)-length(b))[0];
  const result=optimalGoalOrder(world,world.start,world.goals);
  assert.deepEqual(result.order,best.map(g=>g.id));
  assert.ok(Math.abs(result.cost-length(best))<1e-8);
  const greedy=new Mission(world,{ordering:'euclidean'});
  greedy.start();assert.equal(greedy.target.id,'C');
});

test('workflow rejects dependency cycles, missing stages and invalid pick/place transitions', () => {
  const g=(id,after=[],action,pos=[1,1,.4])=>({id,name:id,pos,after,action});
  for(const goals of [[g('a',['b']),g('b',['a'])],[g('a',['missing'])],[g('a',['a'])],[g('a'),g('a')]])
    assert.throws(()=>validateWorkflow(goals,'robot'),{code:'INVALID_WORKFLOW'});
  assert.throws(()=>validateWorkflow([g('a',[],'pick')],'robot'),{code:'INVALID_WORKFLOW'});
  assert.throws(()=>validateWorkflow([g('a',[],'place')],'arm'),{code:'INVALID_WORKFLOW'});
  assert.throws(()=>validateWorkflow([g('a',[],'pick'),g('b',[],'place'),g('c',[],'pick',[0,1,1])],'arm'),{code:'INVALID_WORKFLOW'});
});
