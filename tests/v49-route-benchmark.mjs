// runtime/node tests/v49-route-benchmark.mjs /path/to/v4.8.0/dist/mission-engine.js
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import * as current from '../dist/mission-engine.js';
import {aisleFixture,routeGap} from './v49-route-fixtures.mjs';

const url=new URL('../dist/mission-engine.js',import.meta.url), old=process.argv[2]&&pathToFileURL(resolve(process.argv[2]));
const engines={...(old?{previous:await import(old)}:{}),current};
const hash=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const quantile=(xs,q)=>xs.slice().sort((a,b)=>a-b)[Math.round((xs.length-1)*q)];
function measure(engine,{w,margin,radius},feasible,benchmarkExecution){
  const plan=engine.planPath(w,w.start,w.goals[0].pos,{dynamic:false,margin});
  const gap=plan.ok?routeGap(w,plan.path,radius):null;
  assert.ok(!plan.ok || (feasible && gap>=margin-1e-9));
  let execution=null;
  if(benchmarkExecution){
    const mission=new engine.Mission(w,{margin,arrivalTolerance_m:.005});
    mission.start();for(let i=0;i<7202 && mission.status==='running';i++)mission.tick(.05);
    execution={status:mission.status,arrivals:mission.stationObservations.length,
      overlaps:mission.collisions,minimum_m:Number.isFinite(mission.minClearance)?mission.minClearance:null};
    if(execution.arrivals){
      assert.equal(execution.status,'completed');assert.equal(execution.overlaps,0);
      assert.ok(execution.minimum_m>=margin-1e-9);
    }
  }
  return {found:plan.ok,method:plan.search.method,minimum_m:gap,length_m:plan.length??null,
    graphNodes:plan.search.visibilityNodes??0,graphSegmentTests:plan.search.visibilityChecks??0,execution};
}

const published=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./v48-planning-benchmark.mjs',import.meta.url)),...(old?[fileURLToPath(old)]:[])],{encoding:'utf8'}));
const fixtures=[{id:'4.8-published-offset',f:aisleFixture(0,{reported:true}),feasible:true}];
for(let seed=400;seed<448;seed++){
  const bays=2+Math.floor((seed-400)/12);
  for(const closed of [false,true])fixtures.push({id:'seed-'+seed+(closed?'-closed':'-open'),
    f:aisleFixture(seed,{closed,bays}),feasible:!closed});
}
const rows=fixtures.map(({id,f,feasible})=>{
  if(feasible)assert.ok(routeGap(f.w,f.witness,f.radius)>=f.margin-1e-9);
  return {id,feasible,margin_m:f.margin,gates:f.w.obstacles.length/2,
    ...Object.fromEntries(Object.entries(engines).map(([name,engine])=>[name,measure(engine,f,feasible,feasible)]))};
});
const summary=Object.fromEntries(Object.keys(engines).map(name=>[name,{
  heldOutFound:rows.slice(1).filter(r=>r.feasible && r[name].found).length,
  heldOutUnexpectedAcceptance:rows.slice(1).filter(r=>!r.feasible && r[name].found).length,
  heldOutExecuted:rows.slice(1).filter(r=>r[name].execution?.arrivals===1).length,
  maxGraphSegmentTests:Math.max(...rows.map(r=>r[name].graphSegmentTests)),
}]));
// Warm both implementations, then alternate their order on each repetition.
// Timings cover planning calls only. Hardware and concurrent activity matter.
const times=Object.fromEntries(Object.keys(engines).map(k=>[k,[]]));
for(let rep=0;rep<7;rep++){
  const order=Object.entries(engines);if(rep%2)order.reverse();
  for(const [name,engine] of order){
    const start=performance.now();
    for(const {f:{w,margin}} of fixtures)engine.planPath(w,w.start,w.goals[0].pos,{margin,dynamic:false});
    if(rep)times[name].push(performance.now()-start);
  }
}
for(const [name,batch] of Object.entries(times))summary[name].medianBatch_ms=quantile(batch,.5);
console.log(JSON.stringify({schema:'relverify3d.route-aisles.v1',previousHash:old?await hash(old):null,currentHash:await hash(url),
  protocol:'One published v4.8 miss plus 48 new axis-aligned synthetic 2–5 gate layouts. Seeds 400–447 are held out from development (seeds 0–31 and 108–155) after the controller fix, from the same procedural family; these are not real-site validation. Each new layout is paired with a single undersized aperture. Width, centre, wall depth, axis, direction and requested clearance vary. Analytic continuous distance oracle independently checks all returned segments. Feasible labelled by a constructive witness; a full-width, subdiameter separating wall labels each sealed case. Runs use dynamic=false, 5 mm arrival tolerance. No measured-world scenes.',
  published57:{feasible:published.feasible,closed:published.closed,summary:published.summary},heldOutFeasible:48,heldOutClosed:48,timingMethod:'6 warmed, interleaved 97-case batches in one Node process; median is local wall time, no latency guarantee.',nodeVersion:process.version,summary,rows},null,2));
