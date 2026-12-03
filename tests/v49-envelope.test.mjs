import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, DEVICES, bicycle } from '../dist/mission-engine.js';
import { inspectScene } from '../dist/scene-preflight.js';
import { measureStaticPlan, separatingFixture } from '../dist/route-envelope.js';
import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { configuredWorld } from '../dist/scenario-config.js';

const extraRadius_mm=150,margin=.12;
const worldFor=id=>{const cfg=MISSION_TASKS.find(t=>t.id===id).config;return configuredWorld(cfg);};
test('loaded crossdock: reuse two routes, find two alternatives and keep source geometry unchanged',()=>{
  const w=worldFor('wh-crossdock-merge'),original=structuredClone(w);
  const report=inspectScene(w,{margin,extraRadius_mm});
  assert.equal(report.envelopeCheck.status,'verified');
  assert.deepEqual(report.tasks.map(g=>g.envelope.status),['original','original','alternative','alternative']);
  for(const t of report.tasks){
    const route=t.envelope.alternative ?? t.envelope.nominal;
    assert.ok(route.minimum_m>=.27);
    assert.deepEqual(route.path_m[0],w.start);
    assert.deepEqual(route.path_m.at(-1),w.goals.find(g=>g.id===t.id).pos);
  }
  assert.deepEqual(w,original);
  assert.equal(inspectScene(w,{margin}).envelopeCheck,undefined);
});
test('overhang can invalidate only a goal while nominal preflight stays valid',()=>{
  const w=makeWorld('warehouse','robot');Object.assign(w,{size:[12,12],obstacles:[],start:[0,.35,0],goals:[{id:'edge',pos:[5.46,.35,0]}]});
  w.dynamic.enabled=false;
  const r=inspectScene(w,{margin,extraRadius_mm});
  assert.equal(r.valid,true);assert.equal(r.envelopeCheck.status,'blocked');
  const proof=r.tasks[0].envelope.proof;
  assert.equal(proof.kind,'endpoint');assert.equal(proof.at,'goal');assert.equal(proof.proxy.id,'X+');
  assert.ok(Math.abs(proof.minimum_m-.2)<1e-8);
});
test('a full plane is proof of separation, joined walls supply a certificate while a local enclosure stays unverified',()=>{
  const w=makeWorld('warehouse','robot');Object.assign(w,{size:[12,12],start:[-4,.35,0],goals:[{id:'S',pos:[4,.35,0]}]});
  w.obstacles=[{id:'wall',x:0,z:0,sx:.2,sz:12,h:1}];
  const wall=inspectScene(w,{margin,extraRadius_mm});assert.equal(wall.tasks[0].envelope.proof.kind,'separating-fixture');assert.equal(wall.expanded,0);
  w.obstacles=[-3,3].map(z=>({id:'half'+z,x:0,z,sx:.2,sz:6,h:1}));
  assert.equal(inspectScene(w,{margin,extraRadius_mm}).tasks[0].geometryProof.kind,'section-barrier');
  w.obstacles=[...[3,5].map(x=>({id:'side'+x,x,z:0,sx:.1,sz:2,h:1})),...[-1,1].map(z=>({id:'cap'+z,x:4,z,sx:2,sz:.1,h:1}))];
  const r=inspectScene(w,{margin,extraRadius_mm});
  assert.equal(r.tasks[0].staticReachable,null);assert.equal(r.unverifiedGoalCount,1);
  assert.equal(r.tasks[0].envelope.status,'unverified');assert.equal(r.envelopeCheck.status,'unverified');
});
test('aircraft can fly over a low wall and grazing equality is not a proof of blockage',()=>{
  const w=makeWorld('warehouse','drone');Object.assign(w,{size:[10,10],height:6,start:[-3,2,0],obstacles:[{id:'beam',x:0,z:0,sx:.2,sz:10,h:1}]});
  const target=[3,2,0];assert.equal(separatingFixture(w,target,margin),null);
  w.obstacles[0].h=6-2*(DEVICES.drone.radius+margin);
  assert.equal(separatingFixture(w,target,margin),null);
  w.obstacles[0].h+=.001;assert.equal(separatingFixture(w,target,margin).id,'beam');
  assert.throws(()=>inspectScene(w,{extraRadius_mm:1001}),RangeError);
  assert.throws(()=>inspectScene(makeWorld('workcell','arm'),{extraRadius_mm:1}),RangeError);
});
test('steered vehicle clearance bounds dense independent circular integration including reverse',()=>{
  const w=makeWorld('campus','car');w.dynamic.enabled=false;
  Object.assign(w,{size:[40,40],start:[0,.35,0],obstacles:[{id:'island',x:2,z:.9,sx:.7,sz:.4,h:1}]});
  for (const steer of [-.5,-.2,.2,.5]) for(const sign of [-1,1]){
    const k=Math.tan(steer)/DEVICES.car.wheelbase, distance=3.25;
    const at=s=>[Math.sin(k*s)/k,.35,(1-Math.cos(k*s))/k];
    const goal=at(sign*distance);
    const certificate=measureStaticPlan(w,goal,{ok:true,length:distance,controls:[{distance,steer,sign}]});
    assert.ok(certificate);assert.ok(certificate.path_m.length>2);
    let minimum=Infinity;
    for(let j=0;j<=2000;j++){
      const [x,,z]=at(sign*distance*j/2000);
      const radial=Math.hypot(Math.max(Math.abs(x-2)-.35,0),Math.max(Math.abs(z-.9)-.2,0));
      minimum=Math.min(minimum,radial-DEVICES.car.radius,20-Math.abs(x)-DEVICES.car.radius,20-Math.abs(z)-DEVICES.car.radius);
    }
    assert.ok(certificate.minimum_m<=minimum+1e-10);
    assert.ok(minimum-certificate.minimum_m<.003);
    assert.deepEqual(bicycle(w.start,0,sign,steer,0).pos,w.start);
  }
});
