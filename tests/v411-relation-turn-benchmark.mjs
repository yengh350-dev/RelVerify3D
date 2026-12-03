import {auditTurn} from '../dist/relation-turn.js';
import {createSession,advanceSession,parseQuery,createScene,seededRandom} from '../dist/engine.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const archive=pathToFileURL(resolve(process.argv[2])),old=await import(archive);
const rng=seededRandom(41137),rad=Math.PI/180,rows=[];
let worstResidual=0, falseEndpointPass=0, robustPass=0, startFail=0, midFail=0, checks=0;
const rect=(id,category,x,z,w,d,rotation)=>({id,category,label:id,pos:[x,z],size:[w,category==='zone'?.03:.22,d],rotation,present:true});
// Independent world-coordinate half planes. Transform four physical corners
// individually and use inward unit normals for each painted edge.
function corners(o,angle=o.rotation){const c=Math.cos(angle),s=Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[o.pos[0]+u*o.size[0]/2*c+v*o.size[2]/2*s,o.pos[1]-u*o.size[0]/2*s+v*o.size[2]/2*c]);}
function oracle(zone){const ring=corners(zone),planes=ring.map(([x,z],i)=>{
  const [bx,bz]=ring[(i+1)%4],len=Math.hypot(bx-x,bz-z);return [x,z,(z-bz)/len,(bx-x)/len];});
  return (load,angle)=>Math.min(...corners(load,angle).map(([x,z])=>Math.min(...planes.map(([a,b,n,m])=>(x-a)*n+(z-b)*m))));}
for(let i=0;i<120;i++){
  const a=(rng()*2-1)*Math.PI,w=.8+rng()*1.4,d=w*(.3+rng()*.6);
  const z=rect('z','zone',(rng()-.5)*2,(rng()-.5)*2,w*(1.01+rng()*.37),w*(1.01+rng()*.37),a);
  const p=rect('p','pallet',z.pos[0]+(rng()-.5)*.16,z.pos[1]+(rng()-.5)*.16,w,d,a+(rng()-.5)*.35);
  const turn=i%3===0?(rng()*2-1)*360:(i%2?-90:90),reserve=i%4===0?30:0,r=auditTurn(p,z,turn,reserve);
  // Translate the requested uniform inset to the smaller painted rectangle
  // for the archived version's static whole-footprint query at each endpoint.
  const inset={...z,size:[z.size[0]-reserve/500,.03,z.size[2]-reserve/500]};
  const endpointOK=old.footprintRelation(p,inset).inside&&old.footprintRelation({...p,rotation:p.rotation+turn*rad},inset).inside;
  const count=Math.max(1,Math.ceil(Math.abs(turn)/.025)),measure=oracle(z);let sampleMin=Infinity;
  for(let k=0;k<=count;k++)sampleMin=Math.min(sampleMin,measure(p,p.rotation+turn*rad*k/count));
  checks+=count+1;worstResidual=Math.max(worstResidual,Math.abs(r.worst.clearance_m-sampleMin));
  assert.ok(Math.abs(r.worst.clearance_m-sampleMin)<1e-6);
  assert.equal(r.status==='contained',sampleMin>=reserve/1000);
  if(r.status==='contained')robustPass++;else if(r.status==='insufficient-at-start')startFail++;else midFail++;
  if(endpointOK&&r.status!=='contained')falseEndpointPass++;
  if(r.firstLimit_deg!==null&&r.status!=='insufficient-at-start'){assert.ok(Math.abs(measure(p,p.rotation+r.firstLimit_deg*rad)-reserve/1000)<1e-9);}
  rows.push({i,turn_deg:turn,reserve_mm:reserve,endpointOK,status:r.status,minimum_m:r.worst.clearance_m,sampled_m:sampleMin});
}
const memory=createScene('receiving'),q=parseQuery('找完全位于标线区内的托盘'),raw=structuredClone(memory);raw.objects[1].rotation+=Math.PI/4;raw.version++;
const analyze=(lib)=>lib.advanceSession(lib.createSession(memory,q,'joint',3),raw,'V01').steps[0].changes.filter(c=>c.id==='p1');
const hash=async url=>createHash('sha256').update(await readFile(url)).digest('hex');
const demo=auditTurn(memory.objects[1],memory.objects[0],90,300);
console.log(JSON.stringify({schema:'relverify3d.turn-benchmark.v1',seed:41137,protocol:'Rotated rigid rectangles with one stationary center. Reference checks world-space corners against four signed edge distances every 0.025 degrees. Archived baseline is an endpoint-only application of the static containment predicate, not a historical continuous-turn planner.',
 currentHash:await hash(new URL('../dist/relation-turn.js',import.meta.url)),engineHash:await hash(new URL('../dist/engine.js',import.meta.url)),previousHash:await hash(archive),
 summary:{orders:rows.length,denseSamples:checks,endpointPassButSweepFails:falseEndpointPass,sweepPass:robustPass,insufficientAtStart:startFail,insufficientOnTurn:midFail,maxDenseDifference_m:worstResidual},
 rotationChange:{old:analyze(old),current:analyze({createSession,advanceSession})},receivingExample:demo,rows},null,2));
