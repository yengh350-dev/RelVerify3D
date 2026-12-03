import test from 'node:test';
import assert from 'node:assert/strict';
import {auditTurn,turnSources} from '../dist/relation-turn.js';
import {advanceSession,createScene,createSession,mutateScenario,parseQuery,runEpisode} from '../dist/engine.js';
const load={id:'p',category:'pallet',pos:[0,0],size:[2,.2,1],rotation:0},bay={id:'z',category:'zone',pos:[0,0],size:[2.1,.03,2.1],rotation:0};
const close=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b);
test('endpoint acceptance misses an interior overrun; both signed sweeps return the first limiting angle',()=>{
  for(const sign of [1,-1]){
    const r=auditTurn(load,bay,90*sign);
    assert.equal(r.status,'insufficient-on-turn');
    close(r.start.clearance_m,.05);close(r.end.clearance_m,.05);
    close(r.worst.clearance_m,1.05-Math.sqrt(1.25));
    const first=(Math.atan(.5)-Math.acos(1.05/Math.sqrt(1.25)))*180/Math.PI;
    close(r.firstLimit_deg,sign*first);
  }
});
test('edge contact is allowed at zero reserve; zero yaw, start failure, 360 degrees and excess reserve remain distinct',()=>{
  assert.equal(auditTurn(load,bay,0).status,'contained');
  const z={...bay,size:[Math.sqrt(5),.03,Math.sqrt(5)]};
  for(const angle of [-360,360])assert.equal(auditTurn(load,z,angle).status,'contained');
  assert.equal(auditTurn(load,bay,0,50).status,'contained');
  const bad=auditTurn(load,bay,-90,51);assert.equal(bad.status,'insufficient-at-start');assert.equal(bad.firstLimit_deg,0);
  assert.throws(()=>auditTurn(load,bay,NaN),RangeError);assert.throws(()=>auditTurn(load,bay,90,-1),RangeError);assert.throws(()=>auditTurn({...load,rotation:undefined},bay,0),RangeError);
});
test('common rigid transformations preserve minimum clearance, critical turn, first limit and boundary',()=>{
  const [z,p]=createScene('receiving').objects;
  const original=auditTurn(p,z,90,300);
  close(original.firstLimit_deg,24.78093639,1e-7);
  const common=o=>{const a=1.3,c=Math.cos(a),s=Math.sin(a),[x,z]=o.pos;return {...o,rotation:o.rotation+a,pos:[2+x*c+z*s,-1-x*s+z*c]};};
  const translated=auditTurn(common(p),common(z),90,300);close(original.worst.clearance_m,translated.worst.clearance_m);close(original.worst.turn_deg,translated.worst.turn_deg);
  close(original.firstLimit_deg,translated.firstLimit_deg);assert.equal(original.worst.edge,translated.worst.edge);
});
test('new revision clears available measured turn pairs and old poses cannot leak into the prediction',()=>{
  const m=createScene('receiving'),q=parseQuery('找完全位于标线区内的托盘');
  const s=createSession(m,q,'joint',3,2026),w=mutateScenario(m,'handover',2026,q);
  const before=advanceSession(s,w,'V01');
  assert.equal(before.revisionNotices.length,1);assert.deepEqual(turnSources(before),[]);assert.deepEqual(turnSources({...before,sceneVersion:null}),[]);
  const after=advanceSession(before,w,'V01');
  assert.ok(turnSources(after).every(o=>o.step===2&&o.viewId==='V01'));
  const invalid=structuredClone(after);for(const o of invalid.steps[1].observations)delete o.rotation;
  assert.deepEqual(turnSources(invalid),[]);
});
test('single-view rotation with stationary center is measured and tied to its map reference',()=>{
  const m=createScene('receiving'),q=parseQuery('找完全位于标线区内的托盘'),w=mutateScenario(m,'target-turned',2026,q);
  const result=runEpisode(m,w,q,'joint',4,2026),observed=turnSources(result.run);
  const change=result.run.steps.flatMap(s=>s.changes).find(c=>c.id==='p1');
  close(change.headingDelta_rad,Math.PI/4);assert.equal(change.displacement_m,0);assert.equal(change.priorSource,'map');
  assert.ok(observed.find(o=>o.id==='bay'));assert.ok(observed.find(o=>o.id==='p1'));
  assert.equal(m.objects[1].rotation,.16);
});
