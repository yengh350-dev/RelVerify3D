// Usage: runtime/node tests/v48-planning-benchmark.mjs /optional/archived/dist/mission-engine.js
// Geometry is authored analytically so connectivity and gap labels are known.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import * as current from '../dist/mission-engine.js';

const referencePath=process.argv[2];
const engines=[['current',current]];
if(referencePath)engines.unshift(['previous',await import(pathToFileURL(resolve(referencePath)))]);
const rows=[];
const margin=.12;
function scenario(device){
  const w=current.makeWorld('warehouse',device);
  Object.assign(w,{size:[10,10],height:6,gridResolution:1,obstacles:[]});
  w.dynamic.enabled=false;w.start=[-3,device==='drone'?2:.35,-1.25];
  w.goals=[{id:'G',pos:[3,w.start[1],1.75]}];
  return w;
}
function measure(id, w, physicalPassage, set="development"){
  const row={id,set,physicalPassage};
  for(const [name,engine] of engines){
    const plan=engine.planPath(w,w.start,w.goals[0].pos,{dynamic:false,margin});
    const minimum=plan.ok?Math.min(...plan.path.slice(1).map((b,i)=>current.sweptClearance(w,plan.path[i],b,w.device))):null;
    assert.ok(!plan.ok || (physicalPassage && minimum>=margin-1e-9),id);
    row[name]={found:plan.ok,minimum_m:minimum,expanded:plan.expanded,length_m:plan.length??null,method:plan.search?.method??null};
  }
  rows.push(row);
}
for(const width of [.88,1,1.20,1.48])for(const center of [-.5,-.375,-.25,-.125,0,.125,.25,.375]){
  const w=scenario('robot'),south=center-width/2,north=center+width/2;
  w.obstacles=[{id:'south',x:0,z:(south-5)/2,sx:1.4,sz:south+5,h:5},
    {id:'north',x:0,z:(north+5)/2,sx:1.4,sz:5-north,h:5}];
  measure(`door width=${width} centreZ=${center}`,w,width>=2*(current.DEVICES.robot.radius+margin));
}
for(const h of [3.2,3.5,3.8,4,4.08,4.2,4.4]){
  const w=scenario('drone');
  w.obstacles=[{id:'beam',x:0,z:0,sx:.4,sz:10,h}];
  measure(`beam top=${h}`,w,w.height-h>=2*(current.DEVICES.drone.radius+margin));
}
// Held out from the axis-aligned centred-door fixtures. Vary opening width,
// opposing wall depth, approach/departure, axis orientation and a separate seal.
for (let i=0;i<16;i++) {
  const w=scenario('robot'), width=[.973,1.067,.811,1.009][i%4], center=[-.83,.63,.14,-.07,.92][i%5];
  const south=center-width/2, north=center+width/2;
  w.obstacles=[{id:'shallow-wall',x:.125,z:(south-5)/2,sx:.74,sz:south+5,h:2},
    {id:'deep-wall',x:-.2,z:(north+5)/2,sx:1.6,sz:5-north,h:3}];
  if(i%7===0) w.obstacles.push({id:'seal',x:2,z:0,sx:.17,sz:10,h:2});
  w.start=[-3.07,.35,-2.43+.11*i];w.goals[0].pos=[3.61,.35,2.12-.04*i];
  if(i%2){
    w.start.reverse();w.goals[0].pos.reverse();
    w.obstacles=w.obstacles.map(o=>({...o,x:o.z,z:o.x,sx:o.sz,sz:o.sx}));
  }
  if(i%3===1) [w.start,w.goals[0].pos]=[w.goals[0].pos,w.start];
  measure('held-out doorway '+i,w,width>=2*(current.DEVICES.robot.radius+margin) && i%7!==0,'held-out');
}
// A slalom needs two turns through separate bottlenecks. Free connectivity
// follows from the wide gap between walls; the single-opening connector has
// no guarantee of recovering this topology if neither lattice crosses a gate.
for (const offset of [0,.25]) {
  const w=scenario('robot');
  for(const [x,center] of [[-1.5,-1+offset],[1.5,1+offset]]) {
    const south=center-.485,north=center+.485;
    w.obstacles.push({id:'south'+x,x,z:(south-5)/2,sx:.28,sz:south+5,h:2},
      {id:'north'+x,x,z:(north+5)/2,sx:.28,sz:5-north,h:2});
  }
  w.start=[-3.6,.35,2.1];w.goals[0].pos=[3.8,.35,-2.0];
  measure('held-out double offset '+offset,w,true,'held-out');
}
const summarize=(cases)=>Object.fromEntries(engines.map(([name])=>[name,{
  feasibleFound:cases.filter(r=>r.physicalPassage&&r[name].found).length,
  feasibleMissed:cases.filter(r=>r.physicalPassage&&!r[name].found).length,
  closedIncorrectlyAccepted:cases.filter(r=>!r.physicalPassage&&r[name].found).length,
}]));
const summary=summarize(rows);
const hash=async(path)=>createHash('sha256').update(await readFile(path)).digest('hex');
const currentHash=await hash(new URL('../dist/mission-engine.js',import.meta.url));
console.log(JSON.stringify({fixture:'32 doorway offsets, 7 full-width overhead barriers, and 18 held-out asymmetric/turned/sealed/two-gate layouts. Labels use envelope diameter and physical free space; graphs need not capture every continuous path.',
  requestedMargin_m:margin, gridResolution_m:1, currentHash,previousHash:referencePath?await hash(referencePath):null, rows:rows.length,
  feasible:rows.filter(r=>r.physicalPassage).length, closed:rows.filter(r=>!r.physicalPassage).length, summary,heldOut:summarize(rows.filter(r=>r.set==="held-out")),results:rows},null,2));
