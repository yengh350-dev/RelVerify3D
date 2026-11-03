import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildIndustrialObstacle} from '../dist/industrial-equipment.js';

function context() {
  const materials=new Map(),geometries=new Map();
  return {materials:{materials,geometries,mat(color,metalness,roughness){
    const key=JSON.stringify([color,metalness,roughness]);
    if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,metalness,roughness}));
    return materials.get(key);
  }}};
}
const fixtures=[
  {id:'rack old',type:'rack',x:-7,z:3.3,sx:1.8,sz:4,h:3.2},
  {id:'rack high',type:'rack',x:3,z:-4,sx:2.4,sz:6,h:5.4},
  {id:'material rack',type:'rack',x:2,z:3,sx:3,sz:4,h:2},
  {id:'CNC 02',type:'machine',x:6,z:0,sx:6,sz:6,h:3.8},
  {id:'machine original',type:'machine',x:-8,z:0,sx:4,sz:7,h:3.8},
  {id:'staging palette',type:'pallet',x:0,z:0,sx:2.2,sz:2.4,h:1.5},
  {id:'conveyor X',type:'conveyor',x:5,z:3,sx:8,sz:1.6,h:1.1},
  {id:'conveyor Z',type:'conveyor',x:5,z:3,sx:2.6,sz:18,h:1.2},
  {id:'cabinet',type:'cabinet',x:0,z:-4,sx:1.8,sz:2.4,h:1.9},
  {id:'packing station',type:'packing',x:-1,z:2,sx:3.6,sz:2.4,h:2.1},
];
test('industrial fixture details, including all instances, remain inside their collision AABB',()=>{
  const v=context();
  for(const fixture of fixtures) {
    const p=new THREE.Group();assert.equal(buildIndustrialObstacle(v,fixture,p,{}),true);
    p.updateMatrixWorld(true);
    const b=new THREE.Box3().setFromObject(p),eps=1e-5;
    for(const [axis,lo,hi]of [['x',fixture.x-fixture.sx/2,fixture.x+fixture.sx/2],['y',0,fixture.h],['z',fixture.z-fixture.sz/2,fixture.z+fixture.sz/2]])
      assert.ok(b.min[axis]>=lo-eps&&b.max[axis]<=hi+eps,`${fixture.type} ${fixture.id}: ${axis} ${b.min[axis]}..${b.max[axis]} outside ${lo}..${hi}`);
  }
});
test('high racks are deterministic, richly detailed and batched instead of one draw per bolt',()=>{
  const v=context(),fixture=fixtures[1];
  const build=()=>{const p=new THREE.Group();buildIndustrialObstacle(v,fixture,p,{});return p;};
  const a=build(),b=build();
  const inventory=p=>{const rows=[];p.traverse(o=>{if(o.isInstancedMesh)rows.push({count:o.count,matrix:[...o.instanceMatrix.array],parts:o.userData.industrialParts});});return rows;};
  assert.deepEqual(inventory(a),inventory(b));
  let draws=0,parts=0;a.traverse(o=>{if(o.isMesh)draws++;if(o.isInstancedMesh)parts+=o.count;});
  assert.ok(parts>400,`Too little actual detail: ${parts}`);
  assert.ok(draws<50,`Excessive fixture draw calls: ${draws}`);
});
test('unknown fixtures fall through without altering their parent',()=>{
  const p=new THREE.Group();assert.equal(buildIndustrialObstacle(context(),{type:'building'},p,{}),false);assert.equal(p.children.length,0);
});
