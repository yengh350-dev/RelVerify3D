import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import { Mission, makeWorld, sweptClearance } from '../dist/mission-engine.js';
import { configuredWorld } from '../dist/scenario-config.js';
import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { diagnoseRun, diagnosticEventMatches, recordedFrameTimes, precedingReplayFrame } from '../dist/run-diagnostics.js';

function simulate(config) {
  const world = configuredWorld(config);
  const m = new Mission(world, config);
  m.start();
  while (m.status === 'running') m.tick(.05);
  const out = m.export();
  return {config,status:'completed',result:{world,metrics:out.result,events:m.log,clearanceEpisodes:out.clearanceEpisodes}};
}

test('archived 4.10 campus counterflow retains all three distinct limiting steps', () => {
  const config=MISSION_TASKS.find(t=>t.id==='cp-counterflow').config;
  const result=JSON.parse(gunzipSync(readFileSync(new URL('./v411-motion-legacy.json.gz',import.meta.url))));
  const run={config,status:'completed',result}, d=diagnoseRun(run), risk=d.clearance;
  assert.equal(run.result.metrics.collisions,3);
  assert.equal(run.result.metrics.status,'completed');
  assert.equal(risk.basis,'swept-intervals');
  assert.equal(risk.episodes.length,3);
  assert.ok(Math.abs(risk.minimum_m - (-1.435495)) < 1e-5);
  assert.equal(Math.min(...risk.episodes.map(e=>e.minimum_m)),risk.minimum_m);
  const goalIds=new Set(config.goals.map(g=>g.id));
  for(const [i,e] of risk.episodes.entries()){
    assert.equal(e.proxy.kind,'dynamic');
    assert.ok(e.worstFrom_s>=e.start_s && e.worstTo_s<=e.end_s);
    if(i) assert.ok(e.start_s>risk.episodes[i-1].end_s);
    assert.ok(e.end_s>e.start_s && e.to_m.every(Number.isFinite));
    assert.ok(goalIds.has(e.targetId));
    assert.ok(Math.abs(e.worstTo_s-e.worstFrom_s-.05)<1e-8);
  }
  const worst=risk.episodes.find(e=>e.minimum_m===risk.minimum_m);
  assert.equal(d.findings.find(f=>f.id==='clearance').time,worst.worstTo_s);
  const control=diagnoseRun(simulate({...config,dynamic:false}));
  assert.equal(control.clearance.count,0);
  assert.deepEqual(control.clearance.episodes,[]);
});

test('limiting witness follows exact segment distances to a static fixture and to the world boundary', () => {
  const w=makeWorld('warehouse','robot');
  w.dynamic.enabled=false;
  w.obstacles=[{id:'卧式机床',x:0,z:0,sx:1,sz:1,h:1}];
  const witness={};
  assert.ok(sweptClearance(w,[-2,0,0],[2,0,0],'robot',0,.05,0,witness)<0);
  assert.deepEqual(witness,{kind:'obstacle',id:'卧式机床'});
  assert.ok(sweptClearance(w,[11.99,0,0],[12,0,0],'robot',0,.05,0,witness)<0);
  assert.deepEqual(witness,{kind:'boundary',id:'world'});
});

test('historic and partial runs never borrow an interlock as the time or proxy of a clearance breach', () => {
  const config={device:'robot',margin:.12};
  const result={metrics:{collisionChecksModelled:true, minClearance:-.33,collisions:2},
    events:[{kind:'interlock',t:1},{kind:'collision',t:25},{kind:'collision',t:41}],
    trajectory:[{t:40,minClearance:-.2},{t:41.4,minClearance:-.33},{t:42,minClearance:-.33}].map(f=>({...f,pos:[0,0,0]}))};
  const legacy=diagnoseRun({config,result});
  assert.equal(legacy.clearance.basis,'onset-events');
  assert.deepEqual(legacy.clearance.onsetTimes_s,[25,41]);
  assert.equal(legacy.findings.find(f=>f.id==='clearance').time,41.4);
  for(const malformed of [[{}],[],[{start_s:5,end_s:4}]]){
    const d=diagnoseRun({config,result:{...result,clearanceEpisodes:malformed,trajectory:[]}});
    assert.equal(d.clearance.basis,'onset-events');
    assert.equal(d.findings.find(f=>f.id==='clearance').time,null);
    assert.equal(d.clearance.episodes.length,0);
  }
  const arm=diagnoseRun({config:{...config,device:'arm'},result});
  assert.equal(arm.clearance.basis,'unmodelled');
  assert.equal(arm.clearance.minimum_m,null);
  assert.equal(diagnosticEventMatches('collision','issues'),true);
  assert.equal(diagnosticEventMatches('collision','tasks'),false);
});

test('an open risk retains the last checked time while later nonnegative evidence closes it', () => {
  const w=makeWorld('warehouse','robot');
  w.dynamic.enabled=false;
  w.obstacles=[{id:'bench',x:0,z:0,sx:1,sz:1,h:1}];
  const m=new Mission(w);
  m.stepFrom=[0,0,0]; m.pos=[0,0,0]; m.stepTime=0; m.stepDuration=.05; m.t=.05; m.record();
  const open=structuredClone(m.export().clearanceEpisodes[0]);
  assert.equal(open.start_s,0); assert.equal(open.end_s,.05);
  assert.equal(open.nextNonnegativeStepEnd_s,null);
  m.stepFrom=[0,0,0]; m.pos=[3,0,0]; m.stepTime=.05; m.t=.1; m.record();
  m.stepFrom=[3,0,0]; m.stepTime=.1; m.t=.15; m.record();
  const closed=m.export().clearanceEpisodes[0];
  assert.equal(closed.end_s,.1); assert.equal(closed.nextNonnegativeStepEnd_s,.15);
  assert.equal(m.collisions,1);
});

test('replay resolves original samples, including sparse histories and fractional clock stamps', () => {
  const samples=recordedFrameTimes([{t:12,pos:[1,2,3]},{t:NaN,pos:[0,0,0]},{t:.2,pos:[0,0,0]},{t:8,pos:null}]);
  assert.deepEqual(samples,[.2,12]);
  assert.equal(precedingReplayFrame(samples,11.9),.2);
  assert.equal(precedingReplayFrame(samples,12-2e-14),12);
  assert.equal(precedingReplayFrame(samples,.1),null);
  assert.equal(precedingReplayFrame(samples,14),null);
  assert.equal(precedingReplayFrame([],3),null);
});
