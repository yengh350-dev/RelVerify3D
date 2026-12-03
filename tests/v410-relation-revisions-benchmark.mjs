// Pass a frozen 4.9 dist/engine.js for a paired replay. Neither run receives
// coordinates from the new snapshot before a camera actually observes them.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import * as current from '../dist/engine.js';
import {RELATION_TASKS} from '../dist/relation-catalog.js';

const baselineURL=pathToFileURL(resolve(process.argv[2] || '../relverify3d-before-v4.10/dist/engine.js'));
const previous=await import(baselineURL);
const engines={previous,current};
const count=()=>({rounds:0,definitive:0,wrongDefinitive:0,withheld:0});
const groups=()=>({previous:count(),current:count()});
const catalog=groups(), heldOut=groups(), staticControls={tasks:0,matchingOutcomesAnswersViews:0};
const ids=objects=>objects.map(o=>o.id).sort().join('|');
function evaluateCase(group,m,w,q,v1,v2,groundTruth){
  for(const [name,e] of Object.entries(engines)){
    const s=e.advanceSession(e.advanceSession(e.createSession(m,q,'joint',2,19),m,v1.id),w,v2.id);
    const result=e.conclude(s), tally=group[name];tally.rounds++;
    if(!['verified','no-match','ambiguous'].includes(result.status)){tally.withheld++;continue;}
    tally.definitive++;if(ids(result.matches)!==groundTruth)tally.wrongDefinitive++;
    if(name==='current'){
      const captured=new Set(s.steps.at(-1).observedIds);
      assert.ok(result.fresh.every(id=>captured.has(id)));
    }
  }
}
for(const task of RELATION_TASKS){
  const c=task.config,q=current.parseQuery(c.query),m=current.createScene(c.scene),w=current.mutateScenario(m,'both-moved',c.seed,q);
  const truth=ids(current.evaluateQuery(q,w.objects).matches);
  for(const a of current.VIEWS)for(const b of current.VIEWS)if(a!==b)evaluateCase(catalog,m,w,q,a,b,truth);
  const original=c.change==='none'?m:current.mutateScenario(m,c.change,c.seed,q);
  const a=previous.runEpisode(m,original,q,c.strategy,c.budget,c.seed),b=current.runEpisode(m,original,q,c.strategy,c.budget,c.seed);
  staticControls.tasks++;
  if(a.outcome===b.outcome && a.answer===b.answer && JSON.stringify(a.run.used)===JSON.stringify(b.run.used))staticControls.matchingOutcomesAnswersViews++;
}
// Independent test geometry: seeded pallets rotate and move in/out of two known bays.
// Corners are projected analytically onto each zone's local longitudinal and lateral axes.
const seed=410762,rng=current.seededRandom(seed),n=64;
const obj=(id,category,pos,size,rotation)=>({id,category,label:id,pos,size,rotation,color:'#aabbcc',present:true});
function inside(p,z){
  const cz=Math.cos(z.rotation),sz=Math.sin(z.rotation),dx=p.pos[0]-z.pos[0],dz=p.pos[1]-z.pos[1];
  const delta=p.rotation-z.rotation,c=Math.abs(Math.cos(delta)),s=Math.abs(Math.sin(delta));
  return Math.abs(cz*dx-sz*dz)+(c*p.size[0]+s*p.size[2])/2<=z.size[0]/2+1e-9 &&
    Math.abs(sz*dx+cz*dz)+(s*p.size[0]+c*p.size[2])/2<=z.size[2]/2+1e-9;
}
for(let i=0;i<n;i++){
 const zones=[-1.5,1.5].map((x,j)=>obj('z'+j,'zone',[x,.9*(rng()-.5)],[1.5+rng()*.4,.03,1.5+rng()*.4],rng()*.7));
 const pallets=Array.from({length:3},(_,j)=>obj('p'+j,'pallet',[j===0?-1.5:j===1?1.5:0,j===2?2:0],[.55+.3*rng(),.3,.6],rng()));
 const old={version:1,objects:[...zones,...pallets]},latest=structuredClone(old);
 latest.version=2;
 const moved=latest.objects.filter(o=>o.category==='pallet');
 moved.forEach((p,j)=>{p.pos=[(rng()-.5)*5.8,(rng()-.5)*5.4];p.rotation=rng()*Math.PI;});
 const q=current.parseQuery('找完全位于标线区内的托盘'),truth=ids(moved.filter(p=>zones.some(z=>inside(p,z))));
 assert.equal(ids(current.evaluateQuery(q,latest.objects).matches),truth);
 const a=current.VIEWS[i%12],b=current.VIEWS[(i%12+1+Math.floor(rng()*11))%12];
 evaluateCase(heldOut,old,latest,q,a,b,truth);
}
assert.ok(catalog.previous.wrongDefinitive>0 && heldOut.previous.wrongDefinitive>0);
assert.equal(catalog.current.wrongDefinitive,0);assert.equal(heldOut.current.wrongDefinitive,0);
assert.equal(staticControls.tasks,staticControls.matchingOutcomesAnswersViews);
const hash=async url=>createHash('sha256').update(await readFile(url)).digest('hex');
console.log(JSON.stringify({schema:'relverify3d.revision-evidence-benchmark.v1',previousHash:await hash(baselineURL),currentHash:await hash(new URL('../dist/engine.js',import.meta.url)),
 protocol:'Two prescribed captures. The site publishes a revision between captures. The 4.9 camera/evidence API receives the same two worlds and views. Catalog uses all ordered distinct view pairs for each authored task (correlated) and full-scene geometry. Held-out uses a separate analytic rotated-rectangle containment oracle and one pair per seeded layout. Counts are controlled simulation, not field accuracy or change detection.',seed,heldOutLayouts:n,catalog,heldOut,staticControls},null,2));
