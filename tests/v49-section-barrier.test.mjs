import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionBarrier} from '../dist/section-barrier.js';
import {aisleFixture} from './v49-route-fixtures.mjs';

test('paired gate layouts reject only the shrunken aperture and return indexed transverse witnesses',()=>{
  for(let seed=400;seed<448;seed++){
    for(const closed of [false,true]){
      const {w,margin}=aisleFixture(seed,{closed,bays:2+Math.floor((seed-400)/12)});
      const p=sectionBarrier(w,w.goals[0].pos,margin);
      if(!closed){assert.equal(p,null);continue;}
      assert.equal(p.kind,'section-barrier');assert.equal(p.obstacles.length,2);
      assert.equal(p.axis,seed%2?'Z':'X');
      for(const {id,obstacleIndex} of p.obstacles)assert.equal(w.obstacles[obstacleIndex].id,id);
    }
  }
});
test('staggered slabs can jointly seal a cross section where neither alone blocks a passage',()=>{
  const {w,margin}=aisleFixture(0,{reported:true});
  w.obstacles=[{id:'护栏',x:-.3,z:-2.5,sx:.1,sz:4.5,h:1},{id:'护栏',x:.3,z:2.5,sx:.1,sz:4.5,h:1}];
  const proof=sectionBarrier(w,w.goals[0].pos,margin);
  assert.equal(proof.plane_m,0);assert.deepEqual(proof.obstacles.map(o=>o.obstacleIndex),[0,1]);
  assert.equal(sectionBarrier({...w,device:'drone'},w.goals[0].pos,margin),null);
  assert.equal(sectionBarrier({...w,obstacles:[...Array(97)].map((_,i)=>w.obstacles[i%2])},w.goals[0].pos,margin),null);
});
test('exact tangent at the central opening or room edge remains admissible',()=>{
  const {w,margin,radius}=aisleFixture(0,{reported:true}),r=radius+margin;
  const wall=(a,b)=>({x:0,z:(a+b)/2,sx:.35,sz:b-a,h:2});
  w.obstacles=[wall(-5,-r),wall(r,5)];
  assert.equal(sectionBarrier(w,w.goals[0].pos,margin),null);
  w.obstacles=[wall(-5,.2),wall(.1,5-2*r)];
  assert.equal(sectionBarrier(w,w.goals[0].pos,margin),null);
  w.obstacles=[wall(-5,.2),wall(.1,5-2*r+.002)];
  assert.ok(sectionBarrier(w,w.goals[0].pos,margin));
  assert.equal(sectionBarrier(w,[-2,.35,-2],margin),null);
});
