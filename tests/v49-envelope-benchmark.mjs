import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { configuredWorld } from '../dist/scenario-config.js';
import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { inspectScene } from '../dist/scene-preflight.js';
import { envelopeRadius } from '../dist/route-envelope.js';
const maps=JSON.parse(await readFile(new URL('../dist/data/barn-maps.json',import.meta.url),'utf8')).maps;
const counts={original:0,alternative:0,blocked:0,unverified:0};
const rows=[];
let sampled=0;
const extraRadius_mm=150;
for(const task of MISSION_TASKS){
  const c=task.config;if(c.device==='arm') continue;
  const w=configuredWorld(c,c.domain==='barn'?maps.find(m=>m.id===c.mapId)??maps[c.mapId]:undefined);
  const report=inspectScene(w,{margin:c.margin,extraRadius_mm});
  assert.equal(report.envelopeCheck.requiredClearance_m,c.margin+extraRadius_mm/1000);
  const stations=report.tasks.map(g=>{
    const e=g.envelope;counts[e.status]++;
    const route=e.alternative??e.nominal;
    if(['original','alternative'].includes(e.status)){
      assert.ok(route.minimum_m>=report.envelopeCheck.requiredClearance_m-1e-10);
      const r=envelopeRadius(w);
      // A separate point-to-box implementation samples the delivered reference
      // polyline. Curved car control bounds also have a dense analytic oracle in the tests.
      for(let i=1;i<route.path_m.length;i++){
        const a=route.path_m[i-1],b=route.path_m[i],steps=Math.max(1,Math.ceil(Math.hypot(...a.map((v,j)=>v-b[j]))/.05));
        for(let k=0;k<=steps;k++){
          const [x,y,z]=a.map((v,j)=>v+(b[j]-v)*k/steps);
          let gap=Math.min(w.size[0]/2-Math.abs(x),w.size[1]/2-Math.abs(z),w.device==='drone'?Math.min(y,w.height-y):Infinity)-r;
          for(const o of w.obstacles){
            const dx=Math.max(0,o.x-o.sx/2-x,x-(o.x+o.sx/2)),dz=Math.max(0,o.z-o.sz/2-z,z-(o.z+o.sz/2));
            gap=Math.min(gap,Math.hypot(dx,dz,w.device==='drone'?Math.max(0,y-o.h,-y):0)-r);
          }
          assert.ok(gap>=route.minimum_m-1e-8,task.id+' '+g.id);
          sampled++;
        }
      }
    }
    return {id:g.id,status:e.status,nominal_m:e.nominal?.minimum_m??null,alternative_m:e.alternative?.minimum_m??null,proof:e.proof};
  });
  rows.push({task:task.id,device:c.device,margin_m:c.margin,stations});
}
const hashes={};
for(const name of ['route-envelope.js','section-barrier.js','scene-preflight.js','mission-engine.js']) hashes[name]=createHash('sha256').update(await readFile(new URL('../dist/'+name,import.meta.url))).digest('hex');
console.log(JSON.stringify({extraRadius_mm,tasks:rows.length,stations:Object.values(counts).reduce((a,b)=>a+b,0),counts,sampledReferencePoints:sampled,hashes,rows},null,2));
