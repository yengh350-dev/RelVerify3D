import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../dist/mission-engine.js';
import {inspectItinerary} from '../dist/itinerary-audit.js';
import {inspectScene} from '../dist/scene-preflight.js';
import {edgeTransfer,simulate,replayCarControls} from './v410-itinerary-fixtures.mjs';

test('sequenced car control propagates end pose, reverses the driven prefix, stops before gear changes and reaches every station',()=>{
  for(const seed of [0,3,7,13]){
    const {world,margin}=edgeTransfer(seed),copy=structuredClone(world);
    assert.ok(inspectScene(world,{margin}).tasks.every(t=>t.staticReachable===true));
    const it=inspectItinerary(world,{margin});
    assert.equal(it.status,'verified');assert.deepEqual(it.legs.map(l=>l.method),['direct-search','via-start','via-start']);
    assert.equal(it.completedLegs,3);assert.ok(it.minimumClearance_m>=margin);
    assert.ok(Math.abs(it.legs[0].endHeading_rad)>.1);
    for(let i=1;i<3;i++){
      assert.deepEqual(it.legs[i].from_m,it.legs[i-1].path_m.at(-1));
      assert.equal(it.legs[i].startHeading_rad,it.legs[i-1].endHeading_rad);
    }
    const oracle=replayCarControls(world,it.legs,margin);
    assert.ok(oracle.maxPosError<1e-6);assert.ok(oracle.maxHeadingError<1e-9);
    const run=simulate(engine,world,{ordering:'listed',margin});
    assert.equal(run.status,'completed');assert.deepEqual(run.completed,it.goalOrder);
    assert.equal(run.collisions,0);assert.ok(run.largestArrivalError_m<1e-6);
    assert.ok(Math.abs(run.distance_m-it.totalLength_m)<1e-5);
    assert.equal(run.gearStops,2);assert.equal(run.uninterruptedSignChanges,0);
    assert.deepEqual(copy,world);
  }
});
test('no path after a failed leg and no totals for a partially proven itinerary',()=>{
  const {world,margin}=edgeTransfer(0);
  world.goals[1].pos=[40,.8,0];
  world.goals.forEach((g,i)=>{g.service_s=i+1;});
  const it=inspectItinerary(world,{margin});
  assert.deepEqual(it.legs.map(l=>l.status),['verified','blocked','skipped']);
  assert.equal(it.legs[1].proof.at,'goal');assert.equal(it.legs[1].proof.proxy.id,'X+');
  assert.equal(it.legs[2].from_m,null);assert.equal(it.legs[2].path_m,null);
  assert.equal(it.firstUnfinishedId,'T2');assert.equal(it.totalLength_m,null);
  assert.equal(it.minimumClearance_m,null);assert.equal(it.prefixLength_m,it.legs[0].length_m);
  assert.equal(it.completedLegs,1);
  assert.equal(it.totalRequiredService_s,6);assert.deepEqual(it.legs.map(l=>l.requiredService_s),[1,2,3]);
});
test('a precedence violation is explicit even when each nominal station independently admits a route',()=>{
  const {world,margin}=edgeTransfer(1);world.goals.reverse();
  const report=inspectItinerary(world,{margin});
  assert.equal(report.status,'blocked');assert.equal(report.expanded,0);
  assert.deepEqual(report.legs[0].proof,{kind:'dependency',missingIds:['T2']});
  assert.equal(report.legs[0].status,'blocked');assert.equal(report.legs[2].status,'skipped');
});
test('under a finite budget, unsolved car transfers remain unverified; reachability is distinct from radial-allowance impossibility',()=>{
  const {world,margin}=edgeTransfer(2);
  world.size=[32,24];world.goals[0].pos=[9,.8,2.3];
  const finite=inspectItinerary(world,{margin,maxExpanded:0});
  assert.equal(finite.status,'unverified');assert.equal(finite.expanded,0);
  const original=edgeTransfer(2).world;
  const oversize=inspectItinerary(original,{margin,extraRadius_mm:80});
  assert.equal(oversize.status,'blocked');assert.equal(oversize.legs[0].proof.at,'goal');
  const arm=inspectItinerary(engine.makeWorld('workcell','arm'));
  assert.equal(arm.status,'unsupported');assert.ok(arm.legs.every(l=>l.status==='skipped' && l.reason==='unsupported'));
});
test('duplicate positions maintain car yaw and zero-length evidence; an active person changes no static certificate or original world',()=>{
  const {world,margin}=edgeTransfer(10);
  world.goals[1].pos=world.goals[0].pos.slice();
  const expected=inspectItinerary(world,{margin});
  assert.equal(expected.status,'verified');assert.equal(expected.legs[1].length_m,0);
  assert.equal(expected.legs[1].startHeading_rad,expected.legs[1].endHeading_rad);
  world.dynamic={enabled:true,radius:1,height:3,route:{center:[0,0],span:3,maxSpeed:1}};
  assert.deepEqual(inspectItinerary(world,{margin}),expected);
  assert.equal(new engine.Mission(world,{ordering:'listed',margin}).carOriginControls,null);
});
test('mobile route cost is measured from the preceding certified station, not summed from the common origin',()=>{
  const w=engine.makeWorld('warehouse','robot');
  Object.assign(w,{obstacles:[],start:[0,.35,0],goals:[1,3,2].map((x,i)=>({id:String(i),pos:[x,.35,0]}))});
  const it=inspectItinerary(w);
  assert.deepEqual(it.legs.map(l=>l.length_m),[1,2,1]);assert.equal(it.totalLength_m,4);
  const common=inspectScene(w);assert.deepEqual(common.tasks.map(t=>t.pathLength_m),[1,3,2]);
});
