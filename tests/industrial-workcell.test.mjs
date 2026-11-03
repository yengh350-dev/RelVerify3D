import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildIndustrialWorkcellDetails} from '../dist/industrial-workcell.js';
import {MissionView} from '../dist/mission-view.js';
import {EngineeringMaterials} from '../dist/scene-materials.js';
import {makeWorld} from '../dist/mission-engine.js';

test('precision workcell dressing stays in the 6×5 m footprint and never alters tasks or collision evidence',()=>{
  const v=Object.create(MissionView.prototype),materials=Object.create(EngineeringMaterials.prototype);
  Object.assign(materials,{materials:new Map(),geometries:new Map(),decal:()=>new THREE.MeshStandardMaterial()});
  Object.assign(v,{materials,content:new THREE.Group(),hitObjects:[],world:makeWorld('workcell','arm')});
  const before=structuredClone(v.world),group=buildIndustrialWorkcellDetails(v);
  assert.deepEqual(v.world,before);
  v.content.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(group);
  assert.ok(bounds.min.x>=-3&&bounds.max.x<=3);
  assert.ok(bounds.min.z>=-2.5&&bounds.max.z<=2.5);
  assert.ok(bounds.min.y>=-1e-5&&bounds.max.y<=2);
  assert.equal(group.userData.collisionChecksModelled,false);
  assert.equal(group.userData.entity.kind,'context');
  assert.equal(group.userData.mountingPitch_m,.1);
  assert.equal(v.hitObjects.includes(group),true);
});
