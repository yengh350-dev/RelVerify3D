import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../dist/mission-engine.js';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {configuredWorld} from '../dist/scenario-config.js';
import {aisleFixture,measure} from './v411-motion-fixtures.mjs';
const campus=MISSION_TASKS.find(t=>t.id==='cp-counterflow').config;
test('campus counterflow completes all four handovers within the recorded and independent clearance bounds',()=>{
  for(const dt of [.05,.025,.01]){
    const r=measure(engine,configuredWorld(campus),campus,dt);
    assert.equal(r.status,'completed');assert.equal(r.completed.length,4);assert.equal(r.overlaps,0);
    assert.ok(r.scheduledLegs>0);
    assert.ok(r.lowerBound_m>=campus.margin && r.independentSampleMinimum_m>=campus.margin);
    assert.ok(r.peakTurn_radps<=1.8+1e-8 && r.peakAcceleration_mps2<=.8+1e-8);
  }
});
test('off-centre aisles, one-sided barriers and endpoint retreats respect the complete handover window',()=>{
  for(let seed=402;seed<426;seed++){
    const w=aisleFixture(engine,seed),r=measure(engine,w);
    assert.deepEqual(r.completed,['R']);assert.equal(r.overlaps,0);
    assert.ok(r.lowerBound_m>=.12 && r.independentSampleMinimum_m>=.12);
    assert.ok(r.windowChecks<=5*512 && r.windowChecks>0);
    assert.ok(Math.abs(r.served_s-w.goals[0].service_s)<1e-8);
  }
});
test('no certified corridor leaves the work pending and separates initial overlap from a clearance-only violation',()=>{
  for(const [type,reason,overlaps] of [['closed','aisle-window-unverified',0],['overlap','initial-clearance',1],['gap','initial-clearance',0]]){
    const r=measure(engine,aisleFixture(engine,407,type));
    assert.equal(r.status,'blocked',type);assert.equal(r.terminal.evidence.kind,reason);
    assert.equal(r.overlaps,overlaps);assert.equal(r.served_s,0);assert.equal(r.distance_m,0);
    assert.deepEqual(r.completed,[]);
  }
  const r=measure(engine,aisleFixture(engine,407,'off'));
  assert.equal(r.status,'completed');assert.equal(r.windowChecks,0);
});
