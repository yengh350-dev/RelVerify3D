import * as current from '../dist/engine.js';
import {RELATION_TASKS} from '../dist/relation-catalog.js';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

// Supply a frozen 4.8 engine.js with its sibling modules to reproduce the comparison.
const prevPath=process.argv[2], previous=prevPath?await import(pathToFileURL(prevPath)):null;
const scenarios=[];
const obj=(id,category,x,z,w,d,rotation)=>({id,label:id,category,pos:[x,z],size:[w,.3,d],rotation,present:true});
function contains(zone,pallet){
  // Independent centre/axes support inequalities in the zone frame.
  const dx=pallet.pos[0]-zone.pos[0],dz=pallet.pos[1]-zone.pos[1];
  const c=Math.cos(zone.rotation),s=Math.sin(zone.rotation),a=pallet.rotation-zone.rotation;
  const wa=pallet.size[0]/2,da=pallet.size[2]/2;
  return Math.abs(c*dx-s*dz)+wa*Math.abs(Math.cos(a))+da*Math.abs(Math.sin(a))<=zone.size[0]/2+1e-9 &&
    Math.abs(s*dx+c*dz)+wa*Math.abs(Math.sin(a))+da*Math.abs(Math.cos(a))<=zone.size[2]/2+1e-9;
}
const rng=current.seededRandom(49115);
for(let i=0;i<72;i++){
  const zones=[obj('A','zone',-1.3,.1,2,1.7,rng()*.8),obj('B','zone',1.5,-.2,1.9,1.5,-rng()*.7)];
  const pallets=[obj('P1','pallet',-1.2,.1,.65,.4,rng()),obj('P2','pallet',-.3+rng()*3,-1.1+rng()*3,.4+rng(),.3+rng()*.7,-rng()),obj('P3','pallet',-2+rng()*4,1+rng(),.8,.6,rng())];
  const expected=pallets.filter(p=>!zones.some(z=>contains(z,p))).map(p=>p.id).sort();
  scenarios.push({objects:[...zones,...pallets],expected});
}
const invalid=['找不靠近茶几的椅子','找不是部分重叠的托盘','找红色的托盘','找最大的托盘','找靠近茶几的蓝色椅子','找最靠近书柜的椅子','找靠近茶几或沙发的椅子','找第二个托盘','找与输送机净距不足 0.3 米但有破损的料车','找未完全位于标线区外的托盘','find chair not near table','find a red pallet','find wheelchair near table','find the nearest chair','find chair 1 m left of table','find two chairs near table'];
function evaluate(engine){
 const q=engine.parseQuery('找未完全位于标线区内的托盘');
 const read=(query,objects)=>engine.evaluateQuery(query,objects).matches.map(o=>o.id).sort();
 const exactLayouts=scenarios.filter(({objects,expected})=>!q.error && JSON.stringify(read(q,objects))===JSON.stringify(expected)).length;
 const scene=engine.createScene('receiving');const episode=engine.runEpisode(scene,scene,q,'joint',5,2026);
 const equivalents=['0.3 米','30 厘米','300 毫米','0.3 m','30 cm','300 mm'];
 const supportedMetric=equivalents.filter(value=>{const q=engine.parseQuery(`找与输送机净距不足 ${value} 的料车`);return !q.error && q.threshold===.3 && q.relation==='gapBelow'}).length;
 const catalog=RELATION_TASKS.map(t=>{const c=t.config,q=engine.parseQuery(c.query);assert.ok(!q.error,t.id);const scene=engine.createScene(c.scene);const world=engine.mutateScenario(scene,c.change,c.seed,q);const r=engine.runEpisode(scene,world,q,c.strategy,c.budget,c.seed);return {id:t.id,outcome:r.outcome,answer:r.answer,views:r.run.used}});
 return {engineVersion:engine.VERSION,receivingViolation:{outcome:episode.outcome,answer:episode.answer,expected:'p2'},exactNegativeLayouts:exactLayouts,unsupportedRejected:invalid.filter(s=>engine.parseQuery(s).error).length,equivalentUnits:supportedMetric,catalog};
}
const older=previous && evaluate(previous),now=evaluate(current);
assert.equal(now.exactNegativeLayouts,72);assert.equal(now.unsupportedRejected,invalid.length);assert.equal(now.equivalentUnits,6);assert.equal(now.receivingViolation.answer,'p2');
if(older)assert.deepEqual(older.catalog,now.catalog);
const digest=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
console.log(JSON.stringify({protocol:'relverify3d.query-semantics.v1',scope:'Controlled query language in synthetic scenes; parser/geometry diagnostic, not natural-language accuracy in the field.',seed:49115,layoutCount:scenarios.length,groundTruth:'Independent projected half-extents containment against both rotated known zones; compare exact complement set.',unsupportedQueries:invalid,unitCases:6,templates:RELATION_TASKS.length,catalogOutcomesAnswersAndViewsUnchanged:older?true:null,currentHash:await digest(new URL('../dist/engine.js',import.meta.url)),previousHash:prevPath?await digest(prevPath):null,previous:older && {...older,catalog:undefined},current:{...now,catalog:undefined}},null,2));
