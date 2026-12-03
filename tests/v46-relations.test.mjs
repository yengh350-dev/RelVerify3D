import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SpatialView } from '../dist/view.js';
import { RELATION_SCENE_NAMES, RELATION_TASKS } from '../dist/relation-catalog.js';
import { createScene, validateScene, parseQuery, mutateScenario, evaluateQuery, createSession, conclude, runEpisode, footprintRelation, sense, VIEWS } from '../dist/engine.js';

test('all authored verification tasks execute against distinct, collision-free work cells and cover the four evidence outcomes',()=>{
 const ids=new Set(),configs=new Set(),outcomes=new Set(),predicates=new Set();
 for(const task of RELATION_TASKS){
   assert.ok(!ids.has(task.id));ids.add(task.id);
   const c=task.config,key=JSON.stringify(c);
   assert.ok(!configs.has(key));configs.add(key);
   const q=parseQuery(c.query),memory=createScene(c.scene);
   assert.ok(!q.error,c.query);predicates.add(q.relation);
   assert.equal(validateScene(memory).kind,c.scene);
   assert.equal(memory.name,RELATION_SCENE_NAMES[c.scene]);
   const world=mutateScenario(memory,c.change,c.seed,q);
   const solids=world.objects.filter(o=>o.present&&o.category!=='zone');
   solids.forEach((o,i)=>solids.slice(i+1).forEach(b=>assert.equal(footprintRelation(o,b).overlap,false,task.id+' '+o.id+' '+b.id)));
   const episode=runEpisode(memory,world,q,c.strategy,c.budget,c.seed);
   outcomes.add(episode.outcome);
   assert.ok(episode.steps<=c.budget);
   if(episode.outcome==='verified')assert.deepEqual(episode.truthIds,[episode.answer],task.id);
   if(episode.outcome==='ambiguous')assert.ok(episode.truthIds.length>1);
   if(episode.outcome==='no-match')assert.equal(episode.truthIds.length,0);
   if(c.change==='removed')assert.equal(episode.outcome,'inconclusive',task.id);
   if(c.change==='occluded')assert.ok(world.objects.some(o=>o.id==='screen-1'));
 }
 assert.deepEqual(outcomes,new Set(['verified','inconclusive','no-match','ambiguous']));
 assert.ok(predicates.size>=7);
 assert.equal(ids.size,33);
});
const rect=(id,x,z,w,d,rotation=0)=>({id,category:'cart',pos:[x,z],size:[w,.9,d],rotation});
test('oriented footprint distance and containment respect touching edges, crossing rectangles, and rotation',()=>{
 const anchor=rect('a',0,0,4,1,Math.PI/2);
 const fully=rect('b',0,1,.5,.5);
 assert.equal(footprintRelation(fully,anchor).inside,true);
 assert.equal(footprintRelation(rect('b',.48,.6,.4,.4),anchor).partial,true);
 const touch=rect('b',1,0,1,1);
 assert.equal(footprintRelation(touch,anchor).overlap,false);
 assert.ok(footprintRelation(touch,anchor).gap<1e-8);
 const outside=rect('b',1.5,2.8,1,1);
 assert.ok(Math.abs(footprintRelation(outside,anchor).gap-Math.hypot(.5,.3))<1e-8);
 const same=footprintRelation(anchor,anchor);
 assert.equal(same.inside,true);assert.equal(same.partial,false);
 const cross=footprintRelation(rect('p',0,0,4,.3),rect('q',0,0,.3,4));
 assert.equal(cross.partial,true);
});
test('gap numbers, units and comparison direction have explicit semantics',()=>{
 const c=rect('c',0,0,1,1),conveyor={...rect('b',1.3,0,1,1),category:'conveyor'};
 const below=parseQuery('找与输送机净距不足 0.3 米的料车');
 const above=parseQuery('找与输送机净距至少 0.3 米的料车');
 assert.equal(evaluateQuery(below,[c,conveyor]).matches.length,0);
 assert.equal(evaluateQuery(above,[c,conveyor]).matches[0].id,'c');
 const near={...conveyor,id:'close',pos:[1.05,0]};
 assert.deepEqual(evaluateQuery(above,[conveyor,c,near]).matches,[]);
 const report=evaluateQuery(below,[c,near,conveyor]).matches[0];
 assert.deepEqual(report.anchorIds,['close']);assert.ok(Math.abs(report.gap-.05)<1e-8);
 for(const bad of ['找与输送机净距不足 3 mph 的料车','找与输送机净距不足 0 米的料车','找与输送机净距很远的料车'])
   assert.ok(parseQuery(bad).error,bad);
 assert.equal(parseQuery('料车靠近输送机').target,'cart');
 assert.ok(parseQuery('找料车和输送机').error);
 assert.ok(parseQuery('找货架后方的料车和托盘').error);
});
test('missing and coincident anchors never supply a definitive negative finding',()=>{
 const mem=createScene('pumpbay'),q=parseQuery('找两个水泵之间的仪表');
 const pumps=mem.objects.filter(o=>o.category==='pump');
 pumps[1].pos=[...pumps[0].pos];
 for(const count of [2,1]){
   if(count===1)pumps[1].present=false;
   const s=createSession(mem,q);s.beliefs.forEach(o=>o.status='seen');
   assert.equal(conclude(s).status,'inconclusive');
 }
});
test('semantic work cell meshes render and expose the same floor placement as the sensor',()=>{
 const view=Object.create(SpatialView.prototype);let count=0;
 for(const key of [...new Set(RELATION_TASKS.map(t=>t.config.scene))]){
   view.roomKind=key;
   const memory=createScene(key);
   for(const obj of memory.objects){
     const mesh=view.buildObject(obj),bounds=new THREE.Box3().setFromObject(mesh);
     assert.ok(mesh.children.length>=2,obj.category);assert.ok(!bounds.isEmpty());
     assert.equal(mesh.userData.objectId,obj.id);assert.equal(mesh.rotation.y,obj.rotation);
     assert.deepEqual([mesh.position.x,mesh.position.z],obj.pos);
     count++;
   }
   const observations=VIEWS.flatMap(v=>sense(memory,v,1));
   for(const object of memory.objects)assert.ok(observations.some(o=>o.id===object.id),key+' '+object.id);
 }
 assert.ok(count>60);
});

test('compound measurements join by target identity and need fresh references for both clauses',()=>{
 const memory=createScene('receiving'),task=RELATION_TASKS.find(t=>t.id==='rel-receiving-buffer');
 const query=parseQuery(task.config.query);
 assert.equal(query.relation,'and');assert.deepEqual(query.anchors,['zone','conveyor']);
 const found=evaluateQuery(query,memory.objects).matches;
 assert.deepEqual(found.map(o=>o.id),['p1']);assert.equal(found[0].clauseEvidence.length,2);
 const s=createSession(memory,query);
 s.beliefs.forEach(o=>{o.status=o.category==='conveyor'?'memory':'seen';});
 assert.equal(conclude(s).status,'inconclusive');
 const split=parseQuery('找完全位于标线区内且与输送机净距不足 1.4 米的托盘');
 const separate=split.clauses.map(clause=>evaluateQuery(clause,memory.objects).matches.map(x=>x.id));
 assert.deepEqual(separate,[['p1'],['p2']]);
 assert.deepEqual(evaluateQuery(split,memory.objects).matches,[]);
 assert.ok(parseQuery('找托盘且料车').error);
});

test('a temporary pump-bay screen occludes sight without becoming a cabinet clearance reference',()=>{
 const c=RELATION_TASKS.find(t=>t.id==='rel-pumpbay-remote').config;
 const memory=createScene(c.scene),q=parseQuery(c.query),world=mutateScenario(memory,c.change,c.seed,q);
 const screen=world.objects.find(o=>o.id==='screen-1');
 assert.equal(screen.category,'screen');
 assert.ok(validateScene(world).objects.find(o=>o.id===screen.id));
 assert.equal(parseQuery('找靠近隔板的周转箱').anchors[0],'screen');
 const candidate=evaluateQuery(q,world.objects).matches[0];
 assert.equal(candidate.id,'bin');assert.deepEqual(candidate.anchorIds,['cab']);
 const episode=runEpisode(memory,world,q,c.strategy,c.budget,c.seed);
 assert.equal(episode.outcome,'verified');assert.equal(episode.answer,'bin');
});
