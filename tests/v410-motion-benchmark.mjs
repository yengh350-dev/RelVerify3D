import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as current from '../dist/mission-engine.js';
import {configuredWorld} from '../dist/scenario-config.js';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {fixture,execute} from './v410-motion-fixtures.mjs';
const path=process.argv[2];if(!path)throw Error('Supply an archived v4.9 dist/mission-engine.js');
const previous=await import(pathToFileURL(resolve(path)));
const families=['precision','gate','handoff'], rows=[];
for(const family of families){
  for(const seed of Array.from({length:12},(_,i)=>401+i)){
    const before=execute(previous,fixture(previous,family,seed),{},true);
    const after=execute(current,fixture(current,family,seed),{},true);
    assert.equal(after.status,'completed',family+seed);
    assert.equal(after.overlaps,0);assert.ok(after.modelMinimum_m>=.12-1e-8);
    assert.ok(after.goalError_m<=.005);
    assert.ok(after.sampledActorMin_m>=.12-1e-8);
    if(family==='handoff')assert.ok(after.sampledServiceActorMin_m>=.12-1e-8);
    rows.push({family,seed,before,after});
  }
}
const controls=[];
for(const family of ['parked','sealed','unsafe-start','no-window']){
 const w=fixture(current,family),before=execute(previous,w,{},true),after=execute(current,w,{},true);
 assert.equal(after.status,'blocked');assert.equal(after.service_s,0);assert.deepEqual(after.completed,[]);
 controls.push({family,before,after});
}
const configs=['pv-crossing-return','cp-counterflow','wh-crossdock-merge','fc-metrology-loop'];
const catalog=MISSION_TASKS.filter(t=>configs.includes(t.id)).map(task=>{
  const w=configuredWorld(task.config),options={...task.config,arrivalTolerance_m:task.config.arrivalTolerance_m??.1};
  const before=execute(previous,w,options),after=execute(current,w,options);
  if(task.id==='pv-crossing-return'){
    assert.equal(before.status,'blocked');assert.equal(after.status,'completed');
    assert.equal(after.completed.length,4);assert.equal(after.overlaps,0);
    assert.ok(after.modelMinimum_m>=task.config.margin);
  }
  return {id:task.id,margin_m:task.config.margin,before,after};
});
const summary={};for(const family of families){
  const subset=rows.filter(r=>r.family===family);summary[family]={};
  for(const version of ['before','after']){
    const values=subset.map(r=>r[version]);summary[family][version]={
      finished:values.filter(r=>r.status==='completed').length,
      finishedWithRequiredMargin:values.filter(r=>r.status==='completed'&&r.modelMinimum_m!==null&&r.modelMinimum_m>=.12-1e-8&&!r.overlaps).length,
      worstGoalError_mm:Math.max(...values.map(r=>r.goalError_m*1000)),
      lowestMeasuredActorGap_m:values.some(r=>r.sampledActorMin_m!==null)?Math.min(...values.filter(r=>r.sampledActorMin_m!==null).map(r=>r.sampledActorMin_m)):null,
      lowestServiceActorGap_m:values.some(r=>r.sampledServiceActorMin_m!==null)?Math.min(...values.filter(r=>r.sampledServiceActorMin_m!==null).map(r=>r.sampledServiceActorMin_m)):null,
    };
  }
}
const hash=async f=>createHash('sha256').update(await readFile(f)).digest('hex');
console.log(JSON.stringify({schema:'relverify3d.motion-window.v1',previousHash:await hash(resolve(path)),currentHash:await hash(new URL('../dist/mission-engine.js',import.meta.url)),
  protocol:'Fixed dt 50 ms, 360 s/job maximum; same hand-authored procedural families, 12 additional variants per family, single known sinusoidal actor, no tracking error. Secondary clearance cross-check independently reconstructed relative positions eight times per step. The continuous execution check remains authoritative. A frozen snapshot can be re-evaluated after a certified stationary delay; service clearance is verified over the actual full stationary interval. Real pedestrian prediction is outside this benchmark.',
  families,summary,controls,catalog,rows},null,2));
