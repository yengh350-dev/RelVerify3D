import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import * as current from '../dist/mission-engine.js';
import {inspectItinerary} from '../dist/itinerary-audit.js';
import {inspectScene} from '../dist/scene-preflight.js';
import {configuredWorld} from '../dist/scenario-config.js';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {edgeTransfer,simulate,replayCarControls} from './v410-itinerary-fixtures.mjs';

const archive=process.argv[2];
assert.ok(archive,'Pass the path to the archived 4.9 dist/mission-engine.js');
const previous=await import(pathToFileURL(resolve(archive)));
const maps=JSON.parse(await readFile(new URL('../dist/data/barn-maps.json',import.meta.url),'utf8')).maps;
const catalog=[];
for(const t of MISSION_TASKS.filter(t=>t.config.device!=='arm')){
  const c=t.config,w=configuredWorld(c,c.domain==='barn'?maps.find(m=>m.id===c.mapId):undefined);
  const cases=[];
  for(const extraRadius_mm of [0,150]){
    const result=inspectItinerary(w,{margin:c.margin,extraRadius_mm});
    const direct=inspectScene(w,{margin:c.margin+extraRadius_mm/1000});
    const common=direct.tasks.every(s=>s.staticReachable===true)?direct.tasks.reduce((n,s)=>n+s.pathLength_m,0):null;
    cases.push({extraRadius_mm,commonOriginSum_m:common,status:result.status,totalLength_m:result.totalLength_m,
      firstUnfinishedId:result.firstUnfinishedId,totalRequiredService_s:result.totalRequiredService_s,
      legs:result.legs.map(l=>({from:l.fromId,to:l.toId,method:l.method,length_m:l.length_m,reason:l.reason,minimum_m:l.minimumClearance_m,expanded:l.expanded}))});
  }
  catalog.push({id:t.id,device:c.device,cases});
}

const transfers=[];
for(let seed=100;seed<132;seed++){
  const {world,margin}=edgeTransfer(seed),before=simulate(previous,world,{ordering:'exact',margin}),
    after=simulate(current,world,{ordering:'listed',margin}),chain=inspectItinerary(world,{margin});
  const firstFromOrigin=inspectScene(world,{margin});
  const oracle=replayCarControls(world,chain.legs,margin);
  assert.ok(firstFromOrigin.tasks.every(t=>t.staticReachable===true));
  assert.equal(before.status,'blocked');assert.deepEqual(before.completed,['T1']);
  assert.equal(chain.status,'verified');assert.deepEqual(chain.legs.map(l=>l.method),['direct-search','via-start','via-start']);
  assert.equal(after.status,'completed');assert.deepEqual(after.completed,['T1','T2','T3']);assert.equal(after.collisions,0);
  assert.equal(after.gearStops,2);assert.equal(after.uninterruptedSignChanges,0);
  assert.ok(after.minimum_m>=margin-1e-8);assert.ok(oracle.maxHeadingError<1e-8&&oracle.maxPosError<1e-6);
  transfers.push({seed,required_m:margin,allReachableFromOrigin:true,old:before,current:after,plannedLength_m:chain.totalLength_m,
    plannedMinimum_m:chain.minimumClearance_m,expanded:chain.expanded,oracle});
}
const hashes={};
for(const key of ['mission-engine.js','route-envelope.js','itinerary-audit.js','industrial-operations.js'])hashes[key]=createHash('sha256').update(await readFile(new URL('../dist/'+key,import.meta.url))).digest('hex');
const stock=[0,1].map(i=>{const rows=catalog.map(t=>t.cases[i]);return {extraRadius_mm:rows[0].extraRadius_mm,
  verifiedOrders:rows.filter(r=>r.status==='verified').length,verifiedLegs:rows.reduce((n,r)=>n+r.legs.filter(l=>l.reason==='route').length,0),
  unverifiedOrders:rows.filter(r=>r.status==='unverified').length,blockedOrders:rows.filter(r=>r.status==='blocked').length}});
const summary={layouts:transfers.length,previousCompleted:transfers.filter(r=>r.old.status==='completed').length,
  currentCompleted:transfers.filter(r=>r.current.status==='completed').length,completedLegs:transfers.length*3,
  fullStops:transfers.reduce((n,r)=>n+r.current.gearStops,0),sampledPoses:transfers.reduce((n,r)=>n+r.oracle.samples,0),
  maximumPoseResidual_m:Math.max(...transfers.map(r=>r.oracle.maxPosError)),stock};
console.log(JSON.stringify({schema:'relverify3d.itinerary-benchmark.v1',previousHash:createHash('sha256').update(await readFile(archive)).digest('hex'),
  hashes,protocol:'32 held-back deterministic parameter sets in the same edge-transfer fixture family. Each uses an explicitly constrained T1→T2→T3 sequence, from the same initial pose/geometry and without personnel. 4.9 exact uses precedence to force identical order. Independent signed-circle/wall-distance oracle samples at most 1 mm apart. Catalog compares single-origin spokes with an ordered static traversal, at nominal and +150 mm radial allowance. No physical device performance inferred.',summary,catalog,transfers},null,2));
