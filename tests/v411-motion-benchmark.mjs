// Run with the archived v4.10 mission-engine.js as first argument.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as engine from '../dist/mission-engine.js';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {configuredWorld} from '../dist/scenario-config.js';
import {aisleFixture,measure} from './v411-motion-fixtures.mjs';
const archive=pathToFileURL(resolve(process.argv[2])),old=await import(archive);
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const c=MISSION_TASKS.find(t=>t.id==='cp-counterflow').config;
const cases=[];
for(let seed=402;seed<426;seed++){
  const w=aisleFixture(engine,seed);
  const before=measure(old,w),after=measure(engine,w);
  assert.equal(after.status,'completed');assert.equal(after.overlaps,0);
  assert.ok(after.lowerBound_m>=.12 && after.independentSampleMinimum_m>=.12);
  assert.ok(after.peakAcceleration_mps2<=.8+1e-8 && after.peakTurn_radps<=1.8+1e-8);
  assert.ok(Math.abs(after.served_s-w.goals[0].service_s)<1e-8);
  cases.push({seed,route:w.dynamic.route,start:w.start,goal:w.goals[0],obstacles:w.obstacles,before,after});
}
const safe=rows=>rows.filter(r=>r.status==='completed' && r.overlaps===0 && r.lowerBound_m>=.12).length;
const catalog={before:measure(old,configuredWorld(c),c),after:measure(engine,configuredWorld(c),c)};
const controls=['closed','off','overlap','gap'].map(type=>{
  const w=aisleFixture(engine,407,type);
  return {type,before:measure(old,w),after:measure(engine,w)};
});
const sensitivity=[.05,.025,.01].map(dt=>({dt,result:measure(engine,configuredWorld(c),c,dt)}));
const performanceSamples=Array.from({length:9},()=>{
 const pair={};for (const [v,e] of [['before',old],['after',engine]]) {
   const start=performance.now();const m=new e.Mission(configuredWorld(c),c);m.start();
   while(m.status==='running')m.tick(.05);
   pair[v]={total_ms:performance.now()-start,planning_ms:m.planMS};
 }return pair;
});
const median=(group,field)=>performanceSamples.slice(1).map(p=>p[group][field]).sort((a,b)=>a-b).slice(3,5).reduce((a,b)=>a+b)/2;
console.log(JSON.stringify({schema:'relverify3d.shared-aisle-benchmark.v1',previousHash:await hash(archive),
 currentHash:await hash(new URL('../dist/mission-engine.js',import.meta.url)),
 protocol:'Paired deterministic CPU simulations. Same initial poses, obstacles, service, speed and authored sinusoid for both engines. 24 seeded aisle layouts are drawn from one parametric family. Independent point-to-circle/box measurements at eight substeps per simulation tick. Velocity/acceleration and angular speed use actual successive controller states. Timing is eight warm measurements on this host.',
 summary:{cases:cases.length,beforeSafe:safe(cases.map(v=>v.before)),afterSafe:safe(cases.map(v=>v.after)),requestedMargin_m:.12,
  sampledPoses:cases.reduce((n,r)=>n+r.after.independentSamples,0),lowestIndependentGap_m:Math.min(...cases.map(r=>r.after.independentSampleMinimum_m)),
  largestWindowChecks:Math.max(...cases.map(r=>r.after.windowChecks))},
 catalog,controls,sensitivity,medianWall_ms:{before:median('before','total_ms'),after:median('after','total_ms')},
 medianPlanning_ms:{before:median('before','planning_ms'),after:median('after','planning_ms')},cases},null,2));
