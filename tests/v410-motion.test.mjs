import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../dist/mission-engine.js';
import {fixture,execute} from './v410-motion-fixtures.mjs';

test('full stationary occupation interval includes the sinusoid turning points and grazing minima',()=>{
  const w=fixture(engine,'handoff'),route=w.dynamic.route;
  for(const start of [0,6,19,113])for(const duration of [0,.01,.8,16,82]){
    const a=[2.7,1.1,1.8],v=engine.actorIntervalClearance(w,a,a,start,duration);
    let nearest=Infinity;
    for(let i=0;i<=3200;i++){const t=start+duration*i/3200,ax=route.center[0]+Math.sin(t*route.maxSpeed/route.span)*route.span;
      nearest=Math.min(nearest,Math.hypot(a[0]-ax,a[2]-route.center[1])-engine.DEVICES.drone.radius-w.dynamic.radius);}
    assert.ok(v<=nearest+1e-10 && nearest-v<.0001);
  }
});
test('certified dispatch hold retains simulation time and rechecks a blocked endpoint or an interior gate',()=>{
  for(const family of ['occupied','gate']){
    const w=fixture(engine,family),r=execute(engine,w,{},true);
    assert.equal(r.status,'completed',family);assert.ok(r.holds>0);assert.ok(r.wait_s>=r.dispatchWait_s && r.dispatchWait_s>=.25);
    assert.ok(r.events[0].evidence.holdActorMinimum_m>=.12);
    assert.ok(r.modelMinimum_m>=.12-1e-8);assert.equal(r.overlaps,0);
    assert.ok(r.sampledActorMin_m>=.12-1e-8);
  }
});
test('fine docking under a nearby parallel actor and safely timed service both execute without a forced contact',()=>{
  for(const f of ['precision','handoff']){
    const w=fixture(engine,f),r=execute(engine,w,{},true);
    assert.equal(r.status,'completed',f);assert.ok(r.goalError_m<=.005);
    assert.equal(r.overlaps,0);assert.ok(r.modelMinimum_m>=.12-1e-8);
    if(f==='handoff'){assert.ok(r.holds>0);assert.ok(r.sampledServiceActorMin_m>=.12);assert.ok(Math.abs(r.service_s-6)<1e-8);}
  }
});
test('no temporal release for a parked actor, unsafe waiting site, solid wall or unschedulable service',()=>{
  for(const f of ['parked','unsafe-start','sealed','no-window']){
    const r=execute(engine,fixture(engine,f));
    assert.equal(r.status,'blocked',f);assert.equal(r.holds,0);
    assert.equal(r.service_s,0);assert.deepEqual(r.completed,[]);assert.ok(r.simTime_s<1);
  }
});
test('dynamic mode off does not create waiting events or refuse a stationary handoff',()=>{
  const w=fixture(engine,'handoff');w.dynamic.enabled=false;
  const r=execute(engine,w);assert.equal(r.status,'completed');assert.equal(r.holds,0);assert.ok(Math.abs(r.service_s-6)<1e-8);
});
