// Pass the prior release's dist/engine.js to include a cross-version comparison.
// Each stratum is a deterministic collection of cases, not an independent sample.
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as current from '../dist/engine.js';
import {RELATION_TASKS} from '../dist/relation-catalog.js';
const oldPath=process.argv[2] && resolve(process.argv[2]);
const old=oldPath && await import(pathToFileURL(oldPath));
const sha=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const metadata={current:{engine:current.VERSION,sensor:'oriented-first-hit-27-v1',policy:'budgeted-cover-route-v1',sources:{}}};
for (const file of ['engine.js','relation-sensor.js','relation-view-plan.js','relation-catalog.js'])
 metadata.current.sources[file]=await sha(new URL('../dist/'+file,import.meta.url));
if(old)metadata.previous={engine:old.VERSION,sources:{'engine.js':await sha(oldPath),'relation-catalog.js':await sha(join(dirname(oldPath),'relation-catalog.js'))}};
const models=[...(old?[['v47',old]]:[]),['v48_same_sensor_greedy',current],['v48',current]];
function evaluate(engine,task,c,policy) {
 const q=engine.parseQuery(c.query),memory=task.memory || engine.createScene(c.scene);
 const world=task.world || (c.change==='none'?memory:engine.mutateScenario(memory,c.change,c.seed,q));
 let run=engine.createSession(memory,q,'joint',c.budget,c.seed);
 while(run.used.length<c.budget && !engine.shouldStop(run)){
   if(policy==='v48_same_sensor_greedy'){
     // V4.7 highest single-view weighted gain, using V4.8 visibility for an ablation.
     const candidates=engine.chooseView(run).ranking;
     candidates.sort((a,b)=>b.score-a.score || a.view.id.localeCompare(b.view.id));
     run=engine.advanceSession(run,world,candidates[0].view.id);
   }else run=engine.advanceSession(run,world);
 }
 const verdict=engine.conclude(run),truth=engine.evaluateQuery(q,world.objects).matches.map(v=>v.id).sort();
 const ids=verdict.matches.map(v=>v.id).sort(),decided=['no-match','ambiguous','verified'].includes(verdict.status);
 return {id:task.id,seed:c.seed,change:c.change,budget:c.budget,status:verdict.status,
  supported:decided,wrongDefinitive:decided && JSON.stringify(ids)!==JSON.stringify(truth),views:run.used,
  straightTravel_m:run.steps.reduce((sum,s,i)=>sum+engine.dist(i?run.steps[i-1].view.pos:[0,3.5],s.view.pos),0)};
}
function aggregate(rows) {
 const count=status=>rows.filter(r=>r.status===status).length;
 return {cases:rows.length,verified:count('verified'),ambiguous:count('ambiguous'),'no-match':count('no-match'),inconclusive:count('inconclusive'),
  definitive:rows.filter(r=>r.supported).length,wrongDefinitive:rows.filter(r=>r.wrongDefinitive).length,
  totalObservations:rows.reduce((n,r)=>n+r.views.length,0),
  meanStraightTravel_m:+(rows.reduce((n,r)=>n+r.straightTravel_m,0)/rows.length).toFixed(4)};
}
// Separate held-out layout family. Generate collision-free geometry from fixed
// seeds. Camera/ranking weights are unchanged; no task from the catalog is reused.
function generatedCell(seed) {
 const random=current.seededRandom(seed),objects=[];
 function place(o,others){
   const radius=Math.hypot(o.size[0],o.size[2])/2, span=3.5-radius;
   for(let i=0;i<500;i++){
    const p=[(2*random()-1)*span,(2*random()-1)*span];
    if(others.every(b=>current.dist(b.pos,p)>radius+Math.hypot(b.size[0],b.size[2])/2+.08))return p;
   }
   throw Error('Could not fit seeded fixture '+seed);
 }
 for(const [id,category,size] of [['cart1','cart',[.6,.92,.8]],['cart2','cart',[.55,1.1,.8]],
   ['cart3','cart',[.65,.8,.76]],['p1','pump',[1.05,.8,.8]],['p2','pump',[1,.98,.8]],
   ['wall1','screen',[1.5,1.25+random()*.75,.18]],['wall2','screen',[1.5,1+random()*.85,.18]],['cab','cabinet',[.9,1.55,.6]]]){
   const o={id,label:id,category,size,rotation:random()*Math.PI,present:true};
   o.pos=place(o,objects);objects.push(o);
 }
 const memory={version:1,objects},world=structuredClone(memory);
 if(seed%4!==0){const j=seed%5;world.objects[j].pos=place(world.objects[j],world.objects.filter((_,i)=>i!==j));}
 return {id:'generated-'+seed,memory,world,config:{seed,scene:'generated',change:seed%4===0?'none':'relocated',strategy:'joint',query:'找与水泵净距不足 1.2 米的料车'}};
}
const heldOut=Array.from({length:32},(_,i)=>generatedCell(834840+i));
const strata={
 generatedHeldOut:heldOut.flatMap(t=>[2,3].map(budget=>[t,{...t.config,budget}])),
 defaults:RELATION_TASKS.map(t=>[t,t.config]),
 budgetSweep:RELATION_TASKS.flatMap(t=>[1,2,4].map(budget=>[t,{...t.config,budget}])),
 movedStress:RELATION_TASKS.flatMap(t=>[14,72,216].flatMap(seed=>[1,2].map(budget=>[t,{...t.config,change:'random',seed,budget}]))),
};
const results={};
for(const [name,cases] of Object.entries(strata)){
 const rows=Object.fromEntries(models.map(([policy,engine])=>[policy,cases.map(([t,c])=>evaluate(engine,t,c,policy))]));
 const summary=Object.fromEntries(Object.entries(rows).map(([key,entries])=>[key,aggregate(entries)]));
 const ablated=rows.v48_same_sensor_greedy, fresh=rows.v48;
 const flips= fresh.map((r,i)=>({id:r.id,seed:r.seed,budget:r.budget,change:r.change,
   before:ablated[i].status,after:r.status,previousViews:ablated[i].views,views:r.views})).filter(r=>r.before!==r.after);
 const vsPrevious=old?fresh.flatMap((r,i)=>r.status===rows.v47[i].status?[]:[{id:r.id,seed:r.seed,budget:r.budget,before:rows.v47[i].status,after:r.status}]):[];
 results[name]={summary,changedConclusionsVsSameSensor:flips,changedConclusionsVsPriorRelease:vsPrevious};
}
const camera={pos:[0,0],look:[0,1]}, unit={category:'cabinet',id:'target',size:[.8,1.2,.5],pos:[0,4],present:true};
const sensorCases=[
 ['thin_screen_at_eye',[unit,{category:'screen',id:'wall',size:[3,2,.025],pos:[0,.045],present:true}],false],
 ['visible_above_barrier',[{...unit,size:[.8,3.5,.5]},{category:'screen',id:'wall',size:[3,1.7,.15],pos:[0,2.5],present:true}],true]
].map(([name,objects,expected])=>({name,expectedVisible:expected,measurements:Object.fromEntries(models.filter(([k])=>k!=='v48_same_sensor_greedy').map(([k,engine])=>{
 const fraction=engine.visibility(objects[0],objects,camera);
 return [k,{probeFraction:fraction,observed:engine.sense({objects},camera,1).some(o=>o.id===unit.id)}];}))}));
console.log(JSON.stringify({schema:'relverify3d.spatial-evaluation.v1',metadata,
 protocol:'33 authored tasks, fixed task defaults; a budget sweep on the same tasks (1,2,4); a separate displacement stress set using three fixed seeds (14,72,216) and two budgets (1,2). A held-out family of 32 generated 8m work cells uses seeds 834840–834871, distinct equipment placements, 3 carts, 2 pumps and two rotated screens, budgets 2 and 3. Matching seeds and layouts across budgets are correlated. Prediction uses beliefs. Wrong definitive counts compare a complete known-object verdict with the full synthetic world, not real-world observations. Distances are straight lines between viewpoint centers. Source changes may alter visibility, and only the same-sensor comparison isolates the viewpoint policy.',
 sensorCases,results},null,2));
