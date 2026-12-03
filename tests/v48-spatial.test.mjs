import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {viewSensor, MIN_VISIBLE_FRACTION, pointInView} from '../dist/relation-sensor.js';
import {planEvidenceViews} from '../dist/relation-view-plan.js';
import {createScene,createSession,parseQuery,chooseView,seededRandom,runEpisode,sense,VIEWS,VERSION} from '../dist/engine.js';

const object=(id,pos,size,rotation=0,category='cabinet')=>({id,pos,size,rotation,category,label:id,present:true});
const camera={id:'X',pos:[0,0],look:[0,1]};
test('a screen adjacent to the camera blocks the entire sightline; a taller target can be seen over a lower wall',()=>{
 const target=object('unit',[0,4],[.8,1.2,.5]),thin=object('screen',[0,.045],[3,2,.025]);
 const revealed=objects=>sense({objects},camera,1).some(o=>o.id==='unit');
 assert.equal(revealed([target,thin]),false);
 const tall={...target,size:[.8,3.5,.5]},shortWall=object('barrier',[0,2.5],[3,1.7,.15]);
 assert.equal(revealed([tall,shortWall]),true);
 assert.equal(revealed([target,shortWall]),false);
 assert.equal(viewSensor([target,{...thin,category:'zone'}],camera)(target),1);
 const center=object('occluder',[0,0],[1,2,1]);
 assert.equal(viewSensor([center,target],camera)(target),0);
});
function triangleReference(target,objects,view){
 const geometries=objects.filter(o=>o.id===target.id || o.category!=='zone').map(o=>{
   const geometry=new THREE.BoxGeometry(...o.size),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
   const mesh=new THREE.Mesh(geometry,material);mesh.position.set(o.pos[0],o.size[1]/2,o.pos[1]);mesh.rotation.y=o.rotation;mesh.updateMatrixWorld();
   mesh.name=o.id;return mesh;
 });
 const ray=new THREE.Raycaster(),eye=new THREE.Vector3(...[view.pos[0],1.6,view.pos[1]]);
 const objectMesh=geometries.find(m=>m.name===target.id);
 let visible=0;
 for(const a of [-.4,0,.4])for(const b of [-.4,0,.4])for(const h of [.15,.5,.85]){
  const point=objectMesh.localToWorld(new THREE.Vector3(a*target.size[0],(h-.5)*target.size[1],b*target.size[2]));
  if(!pointInView([point.x,point.z],point.y,view))continue;
  ray.set(eye,point.clone().sub(eye).normalize());
  const hits=ray.intersectObjects(geometries,false);
  if(hits[0]?.object.name===target.id)visible++;
 }
 for(const m of geometries){m.geometry.dispose();m.material.dispose();}
 return visible/27;
}
test('oriented sensor matches independent Three.js triangle first-hit intersection for 128 seeded cluttered arrangements',()=>{
 const r=seededRandom(4608),camera={pos:[0,-3.45],look:[0,1.3]};let partial=0;
 for(let i=0;i<128;i++){
  const target=object('target',[(r()-.5)*2,.6+2*r()],[.3+r(),.6+2.5*r(),.4+r()],r()*Math.PI);
  const objects=[target,...Array.from({length:4},(_,j)=>object('b'+j,[(r()-.5)*3.8,-2.5+2*r()],[.2+1.2*r(),.4+1.9*r(),.15+.5*r()],r()*Math.PI))];
  const f=viewSensor(objects,camera)(target);assert.equal(f,triangleReference(target,objects,camera));
  if(f>0&&f<1)partial++;
  const mirrored=objects.map(o=>({...o,pos:[-o.pos[0],o.pos[1]],rotation:-o.rotation}));
  assert.equal(f,viewSensor(mirrored,camera)(mirrored[0]));
 }
 assert.ok(partial>=30);
});
test('two complementary views cover all six dependencies where selecting the largest first can only cover five',()=>{
 const rows=[['A',[0,1],'1234'],['B',[2,0],'125'],['C',[3,0],'346']].map(([id,pos,ids])=>({view:{id,pos},expectedIds:ids.split('')}));
 assert.deepEqual(planEvidenceViews(rows,2,[0,0]),{viewIds:['B','C'],expectedCoverage:6,travel:3});
 assert.deepEqual(planEvidenceViews(rows,1,[0,0]),{viewIds:['A'],expectedCoverage:4,travel:1});
 assert.equal(planEvidenceViews(rows,0,[0,0]),null);
});
test('view selection matches an exhaustive permutation oracle on seeded sets with exposure, exploration and travel costs',()=>{
 const r=seededRandom(8248);
 for(let k=0;k<60;k++){
  const rows=Array.from({length:5},(_,i)=>({view:{id:'V'+i,pos:[i,2*r()]},expectedIds:Array.from({length:7},(_,j)=>'o'+j).filter(()=>r()<.45),expectedGain:k%2?r():0,newCells:k%2?Math.floor(r()*20):0}));
  const budget=1+k%4, origin=[0,-1], actual=planEvidenceViews(rows,budget,origin);
  let best={covered:0,length:0,travel:0,utility:-Infinity};
  function walk(path,covered,last,travel){
   const first=rows[path[0]],utility=first?3*first.expectedGain+.06*first.newCells-.025*travel:-Infinity;
   if(covered.size>best.covered || (covered.size===best.covered && (path.length<best.length || path.length===best.length && utility>best.utility+1e-10)))best={covered:covered.size,length:path.length,travel,utility};
   if(path.length===budget)return;
   rows.forEach((row,i)=>{if(path.includes(i))return;
    walk([...path,i],new Set([...covered,...row.expectedIds]),row.view.pos,travel+Math.hypot(row.view.pos[0]-last[0],row.view.pos[1]-last[1]));});
  }
  walk([],new Set(),origin,0);
  assert.equal(actual.expectedCoverage,best.covered);assert.equal(actual.viewIds.length,best.length);assert.ok(Math.abs(actual.travel-best.travel)<1e-9);
 }
});
test('sensor, planner and manual path have recorded provenance while predictions remain separate from fresh observations',()=>{
 const scene=createScene('receiving'),q=parseQuery('找完全位于标线区内的托盘'),s=createSession(scene,q,'joint',3);
 const selected=chooseView(s);assert.ok(selected.plan.expectedCoverage>0);assert.equal(s.steps.length,0);
 const result=runEpisode(scene,scene,q,'joint',3,42),manual=runEpisode(scene,scene,q,'joint',3,42,[selected.view.id]);
 assert.equal(result.sensorModel,'oriented-first-hit-27-v1');assert.equal(result.engineVersion,VERSION);
 assert.equal(result.policyModel,'budgeted-cover-route-v1');assert.equal(manual.policyModel,'prescribed-views-v1');
 for(const o of manual.run.steps[0].observations)assert.ok(o.fraction>=MIN_VISIBLE_FRACTION);
 assert.equal(VIEWS.length,12);
});
