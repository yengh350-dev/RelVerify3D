// runtime/node tests/v49-section-benchmark.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {sectionBarrier} from '../dist/section-barrier.js';
import {DEVICES,makeWorld} from '../dist/mission-engine.js';
import {aisleFixture} from './v49-route-fixtures.mjs';

// Independent certificate verification without computing or merging forbidden
// intervals: distance to a union of rectangles varies at most one metre/metre.
// A midpoint plus the interval's half-length bounds the maximum clearance.
function verifyProof(w,margin,proof){
  const radius=DEVICES[w.device].radius+margin;
  const half=w.size[proof.axis==='X'?1:0]/2-radius;
  let slices=0;
  function covered(lo,hi,depth){
    slices++;
    const mid=(lo+hi)/2;
    const x=proof.axis==='X'?proof.plane_m:mid,z=proof.axis==='X'?mid:proof.plane_m;
    const nearest=Math.min(...proof.obstacles.map(({obstacleIndex})=>{
      const o=w.obstacles[obstacleIndex];
      return Math.hypot(Math.max(0,Math.abs(x-o.x)-o.sx/2),Math.max(0,Math.abs(z-o.z)-o.sz/2));
    }));
    if(nearest+(hi-lo)/2<radius)return true;
    if(nearest>=radius || depth===28)return false;
    return covered(lo,mid,depth+1)&&covered(mid,hi,depth+1);
  }
  assert.ok(covered(-half,half,0),'independent continuous certificate failed');
  return slices;
}

const paired={openLayouts:0,openBlocked:0,sealedLayouts:0,sealedProven:0};
const mixed={layouts:0,proven:0,unverified:0,independentlyConfirmed:0,maxPiecesInProof:0,maxOracleIntervals:0};
for(let seed=400;seed<448;seed++)for(const closed of [false,true]){
  const {w,margin}=aisleFixture(seed,{closed,bays:2+Math.floor((seed-400)/12)});
  const p=sectionBarrier(w,w.goals[0].pos,margin);
  if(closed){paired.sealedLayouts++;if(p){paired.sealedProven++;verifyProof(w,margin,p);}}
  else{paired.openLayouts++;if(p)paired.openBlocked++;}
}
let state=200903;const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
for(let i=0;i<256;i++){
  const device=i%2?'car':'robot',margin=.06+rand()*.3;
  const w=makeWorld('warehouse',device);Object.assign(w,{size:[20,18],start:[-7,.35,-2],obstacles:[]});
  const target=[7,.35,1],n=2+i%5,R=DEVICES[device].radius+margin, span=18/n;
  for(let k=0;k<n;k++){
    const lo=-9+k*span+(k?(.45+rand()*.8)*R:0);
    const hi=-9+(k+1)*span-(k<n-1?(.45+rand()*.8)*R:0);
    w.obstacles.push({id:'rail-'+k,x:(rand()-.5)*R*2.4,z:(lo+hi)/2,sx:.16+rand()*.7,sz:hi-lo,h:2});
  }
  if(w.obstacles.some(o=>o.sz<=0)){i--;continue;}
  const proof=sectionBarrier(w,target,margin);mixed.layouts++;
  if(!proof){mixed.unverified++;continue;}
  mixed.proven++;mixed.maxPiecesInProof=Math.max(mixed.maxPiecesInProof,proof.obstacles.length);
  mixed.maxOracleIntervals=Math.max(mixed.maxOracleIntervals,verifyProof(w,margin,proof));mixed.independentlyConfirmed++;
}
const hash=createHash('sha256').update(await readFile(new URL('../dist/section-barrier.js',import.meta.url))).digest('hex');
console.log(JSON.stringify({schema:'relverify3d.section-barrier.v1',algorithmSha256:hash,
  contract:'Sufficient obstruction certificate on a separating axis-aligned section for up to 96 ground-fixture proxies. An absent proof is inconclusive. Sealed synthetic gate apertures are 16 mm smaller than the required diameter.',
  oracle:'Independent recursive distance-to-union bound from the 1-Lipschitz property; each accepted witness covers its continuous section. Non-certified randomly staggered layouts have no asserted connectivity label.',paired,mixed},null,2));
