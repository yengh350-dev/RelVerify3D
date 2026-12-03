import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { assessShiftCapacity, assessFieldSamples } from '../dist/shift-capacity.js';

const input={shiftMinutes:10,reserveMinutes:1,unitsPerOrder:10,targetUnits:40,mode:'repeat',resetSeconds:30,delayPercent:20};
function recorded({seconds=100,service=10,wait=10,end=[10,.35,0]}={}) {
  const start=[0,.35,0],goals=[{id:'A',name:'交接位',pos:end,service_s:service}];
  const config={domain:'warehouse',device:'robot',speed:1,margin:.12,dynamic:false,ordering:'listed',goals};
  return {id:'record-A',status:'completed',config,result:{source:'server-worker',schemaVersion:6,step_s:.05,engineVersion:'0'.repeat(64),config,
    stationObservations:[{goalId:'A',phase:'station-arrival',position_m:end,time_s:seconds-service}],
    world:{goals,start,geometryHash:'1'.repeat(64)},
    metrics:{status:'completed',completed:['A'],distance:10,simTime:seconds,serviceTime_s:service,waitTime_s:wait,
      minClearance:.2,collisionChecksModelled:true,collisions:0,planningMS:12,expanded:3,
      handovers:[{fromId:null,toId:'A',start_m:start,end_m:end,start_s:0,arrival_s:seconds-service,
        end_s:seconds,served_s:service,length_m:10,complete:true}]}}};
}
const evaluate=(opts={},r=recorded())=>assessShiftCapacity(r,{...input,...opts});

test('one simulated order is one batch; use N-1 resets, reserve and wait exactly once',()=>{
  const r=evaluate();
  assert.equal(r.availableSeconds,540);assert.equal(r.requiredOrders,4);
  assert.equal(r.orderSeconds,100);assert.equal(r.returnDistance_m,10);
  assert.deepEqual(r.nominal,{orders:4,units:40,usedSeconds:490,spareSeconds:50,targetSlackSeconds:50});
  assert.deepEqual(r.conservative,{orders:3,units:30,usedSeconds:432,spareSeconds:108,targetSlackSeconds:-48});
  assert.equal(r.status,'sensitive');assert.equal(r.bottleneck.secondsPerOrder,80);
  assert.equal(evaluate({targetUnits:41}).status,'shortfall');
  assert.equal(evaluate({targetUnits:29}).status,'meets');
});
test('finite budget and integer demand boundaries include the exact last delivery',()=>{
  const a=evaluate({shiftMinutes:5.5,reserveMinutes:0,resetSeconds:15,delayPercent:0,targetUnits:30});
  assert.equal(a.nominal.orders,3);assert.equal(a.nominal.spareSeconds,0);
  const short=evaluate({shiftMinutes:(330-.000002)/60,reserveMinutes:0,resetSeconds:15});
  assert.equal(short.nominal.orders,2);
  assert.equal(evaluate({shiftMinutes:10,reserveMinutes:10}).nominal.orders,0);
  assert.equal(evaluate({targetUnits:1,shiftMinutes:100/60,reserveMinutes:0}).nominal.orders,1);
  // Ensure an exact tick when the simulator accumulated 2158 binary samples of 0.05.
  const elapsed=107.89999999999601;
  assert.equal(evaluate({shiftMinutes:107.9/60,reserveMinutes:0},recorded({seconds:elapsed})).nominal.orders,1);
});
test('single-order mode and repeated open routes have distinct reset semantics',()=>{
  const single=evaluate({mode:'single',resetSeconds:null});assert.equal(single.nominal.orders,1);
  assert.equal(single.nominal.targetSlackSeconds,null);
  assert.equal(evaluate({resetSeconds:null}).status,'needs-reset');
  assert.equal(evaluate({resetSeconds:0}).status,'needs-reset');
  assert.equal(evaluate({resetSeconds:8}).status,'needs-reset'); // 10 m at most 1.2 m/s
  const closed=recorded({end:[0,.35,0]});
  assert.equal(evaluate({resetSeconds:null},closed).status,'needs-reset');
  assert.equal(evaluate({resetSeconds:0},closed).nominal.orders,5);
});
test('invalid shift inputs receive a typed 422 error',()=>{
  for(const p of [{shiftMinutes:0},{reserveMinutes:-1},{reserveMinutes:10.1},{targetUnits:0},{unitsPerOrder:1.5},
    {mode:'parallel'},{resetSeconds:-.01},{delayPercent:Infinity},{resetSeconds:'30'},{unitsPerOrder:1e9}])
    assert.throws(()=>evaluate(p),{status:422,code:'INVALID_SHIFT_INPUT'});
});
test('rejects partial, overloaded, unmodelled, missing, and inconsistent execution evidence',()=>{
  const changes=[r=>{r.status='running';},r=>{r.result.metrics.status='timeout';},r=>{r.result.metrics.collisions=1;},
    r=>{r.result.metrics.minClearance=.11;},r=>{r.result.config={...r.config,speed:1.5};},r=>{r.config.device='arm';},r=>{r.result.source='client-preview';},
    r=>{r.result.metrics.waitTime_s=99;},r=>{delete r.result.metrics.handovers;},r=>{delete r.result.stationObservations;},r=>{r.result.engineVersion='missing';},r=>{r.result.world.goals=[null];},
    r=>{r.result.metrics.handovers[0].served_s=0;},r=>{r.result.metrics.completed=['A','A'];}];
  for(const change of changes){const r=recorded();change(r);const out=evaluate({},r);assert.equal(out.status,'ineligible');assert.equal(out.nominal,null);}
});
test('field slow envelope uses measured maxima including distinct samples and avoids reapplying delay',()=>{
  const report=evaluate(), samples=[{orderSeconds:120,resetSeconds:20},{orderSeconds:105,resetSeconds:32}];
  const r=assessFieldSamples(report,samples);
  assert.equal(r.status,'observed');assert.equal(r.minOrderSeconds,105);assert.equal(r.maxOrderSeconds,120);
  assert.equal(r.maxResetSeconds,32);assert.equal(r.count,2);
  assert.ok(Math.abs(r.minDeviationPercent-5)<1e-10);assert.ok(Math.abs(r.maxDeviationPercent-20)<1e-10);
  assert.deepEqual(r.slowCase,{orders:3,units:30,usedSeconds:424,spareSeconds:116,targetSlackSeconds:-36});
  assert.equal(assessFieldSamples(report,[{orderSeconds:130}]).status,'missing-reset');
  assert.equal(assessFieldSamples(report,[{orderSeconds:130,resetSeconds:0}]).status,'unavailable');
  assert.equal(assessFieldSamples(evaluate({mode:'single'}),[{orderSeconds:130}]).slowCase.orders,1);
  assert.equal(assessFieldSamples(evaluate({resetSeconds:null}),samples).status,'observed');
  assert.equal(assessFieldSamples(report,[]).status,'empty');
});
test('observations cannot qualify a failed simulation; bad time data cannot become throughput',()=>{
  const r=recorded();r.result.metrics.collisions=1;
  assert.equal(assessFieldSamples(evaluate({},r),[{orderSeconds:30,resetSeconds:20}]).slowCase,null);
  for(const x of [[{}],[{orderSeconds:null}],[{orderSeconds:0}],[{orderSeconds:5,resetSeconds:-1}],Array(51).fill({orderSeconds:10})])
    assert.throws(()=>assessFieldSamples(evaluate(),x),{status:422});
});
test('field timing cannot omit mandatory station service or travel through the capture radius',()=>{
  const r=evaluate();
  assert.ok(Math.abs(r.minimumOrderSeconds-((10-.1)/1.2+10))<1e-8);
  assert.equal(assessFieldSamples(r,[{orderSeconds:r.minimumOrderSeconds-0.001,resetSeconds:30}]).status,'unavailable');
  assert.equal(assessFieldSamples(r,[{orderSeconds:r.minimumOrderSeconds,resetSeconds:30}]).status,'observed');
});
test('integer shift arithmetic agrees with independently adding 1200 finite schedules',()=>{
  let state=1021;
  const rnd=max=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state%max;};
  for(let i=0;i<1200;i++){
    const duration=40+rnd(160),reset=10+rnd(80),budget=rnd(36000),amount=1+rnd(17);
    const opts={resetSeconds:reset,reserveMinutes:0,shiftMinutes:(budget+.3)/60,unitsPerOrder:amount};
    const r=evaluate(opts,recorded({seconds:duration}));
    let clock=0,n=0;
    while(clock+duration+(n?reset:0)<=budget+.3){clock+=duration+(n?reset:0);n++;}
    assert.equal(r.nominal.orders,n);assert.equal(r.nominal.usedSeconds,clock);assert.equal(r.nominal.units,n*amount);
  }
});
test('a freshly executed server warehouse transfer exposes measured time and qualified finite shift',async()=>{
  const config={domain:'warehouse',device:'robot',layout:'industrial-v1',operationProfile:'shift',
    speed:1,margin:.12,dynamic:false,ordering:'exact',mapId:0};
  const result=await new Promise((ok,no)=>{
    const worker=new Worker(new URL('../server/worker.mjs',import.meta.url),{workerData:{config},execArgv:[]});
    worker.on('message',m=>{if(m.result)ok(m.result);if(m.error)no(Error(m.error));});
    worker.once('error',no);
  });
  const actual=assessShiftCapacity({config,id:'worker',result,status:'completed'},{...input,shiftMinutes:480,reserveMinutes:45,resetSeconds:120});
  assert.ok(actual.nominal && actual.nominal.orders>1,actual.reason);assert.ok(actual.orderSeconds>0);
  assert.equal(actual.orderSeconds,Math.round(result.metrics.simTime/result.step_s)*result.step_s);
  assert.equal(actual.nominal.units,actual.nominal.orders*input.unitsPerOrder);
});

test('target stopwatch limits invert the finite shift exactly, including the last reset',()=>{
  const target=evaluate({targetUnits:40});
  assert.deepEqual(target.targetPace,{maxResetSeconds:46.666666,maxOrderSeconds:112.5});
  assert.equal(evaluate({resetSeconds:target.targetPace.maxResetSeconds}).nominal.units,40);
  assert.equal(evaluate({resetSeconds:target.targetPace.maxResetSeconds+.000001}).nominal.units,30);
  const missing=evaluate({resetSeconds:null});
  assert.equal(missing.targetPace.maxResetSeconds,46.666666);assert.equal(missing.targetPace.maxOrderSeconds,null);
  assert.equal(evaluate({mode:'single'}).targetPace,null);
  assert.deepEqual(evaluate({mode:'single',targetUnits:1}).targetPace,{maxResetSeconds:null,maxOrderSeconds:540});
  assert.equal(evaluate({shiftMinutes:400/60,reserveMinutes:0}).targetPace.maxResetSeconds,0);
  assert.equal(evaluate({shiftMinutes:399/60,reserveMinutes:0}).targetPace.maxResetSeconds,null);
});
