// Run with node tests/v410-handover-benchmark.mjs /path/to/archived/4.9.
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {reviewHandovers} from '../dist/handover-review.js';
import {analyzeRun} from '../dist/experiment-analysis.js';
import {MISSION_TASKS} from '../dist/mission-catalog.js';

const current=fileURLToPath(new URL('../',import.meta.url));
export async function collectRun(config,root=current){
  const result=await new Promise((ok,no)=>{
    const worker=new Worker(join(root,'server/worker.mjs'),{workerData:{config},execArgv:[]});
    const timeout=setTimeout(()=>{worker.terminate();no(Error('Worker evidence timed out'));},45000);
    worker.once('error',no);
    worker.on('message',data=>{if(data.error)no(Error(data.error));if(data.result)ok(data.result)});
    worker.once('exit',code=>{clearTimeout(timeout);if(code)no(Error('Worker exited '+code));});
  });
  return {id:'fixture',config,status:'completed',result};
}
export const copyTemplate=()=>structuredClone(MISSION_TASKS.find(t=>t.id==='wh-crossdock-merge').config);

async function runBenchmark(oldRoot){
  const rows=[];
  for(const t of MISSION_TASKS.filter(t=>t.config.device!=='arm')){
    const run=await collectRun({...t.config,ordering:'listed'}),review=reviewHandovers(run),metrics=run.result.metrics;
    const signed=metrics.handovers??[];
    assert.equal(review.status,metrics.status==='completed'?'verified':'partial',t.id);
    assert.deepEqual(signed.filter(s=>s.complete).map(s=>s.toId),metrics.completed);
    const length=signed.reduce((n,s)=>n+s.length_m,0),service=signed.reduce((n,s)=>n+s.served_s,0);
    rows.push({id:t.id,taskStatus:metrics.status,reviewStatus:review.status,analysis:analyzeRun(run).status,
      legs:signed.length,completedLegs:metrics.completed.length,distanceResidual_m:Math.abs(metrics.distance-length),
      dwellResidual_s:Math.abs(metrics.serviceTime_s-service)});
  }
  const config=copyTemplate(),currentRun=await collectRun(config),previous=await collectRun(config,oldRoot);
  const partialConfig=copyTemplate();partialConfig.ordering='listed';partialConfig.goals.forEach(g=>g.service_s=120);
  const partial=await collectRun(partialConfig);
  const zeroConfig=copyTemplate();zeroConfig.ordering='listed';zeroConfig.goals[0].service_s=0;
  const zero=await collectRun(zeroConfig);
  const historical={archivedVersion:JSON.parse(await readFile(join(oldRoot,'package.json'))).version,
    originalAnalysis:analyzeRun(previous).status,oldLedger:reviewHandovers(previous).status,
    currentAnalysis:analyzeRun(currentRun).status,currentLedger:reviewHandovers(currentRun).status};
  const hashes={};for(const file of ['mission-engine.js','handover-review.js','experiment-analysis.js'])hashes[file]=createHash('sha256').update(await readFile(join(current,'dist',file))).digest('hex');
  return {schema:'relverify3d.handover-benchmark.v1',hashes,scope:'Actual server workers, synthetic catalog layouts. Ledger residuals compare leg sums against independently accumulated worker totals. A worker terminal status can still carry an incomplete mission.',
    historical,rows,summary:{orders:rows.length,verified:rows.filter(r=>r.reviewStatus==='verified').length,partial:rows.filter(r=>r.reviewStatus==='partial').length,
      completedLegs:rows.reduce((v,r)=>v+r.completedLegs,0),largestDistanceResidual_m:Math.max(...rows.map(r=>r.distanceResidual_m)),largestDwellResidual_s:Math.max(...rows.map(r=>r.dwellResidual_s))},
    partialTimeout:{missionState:partial.result.metrics.status,review:reviewHandovers(partial).status,legs:partial.result.metrics.handovers.map(r=>({id:r.toId,complete:r.complete,served_s:r.served_s}))},
    explicitZero:{id:zero.result.metrics.handovers[0].toId,served_s:zero.result.metrics.handovers[0].served_s,review:reviewHandovers(zero).status}};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.ok(process.argv[2],'Pass a runnable archived 4.9 project root');
  console.log(JSON.stringify(await runBenchmark(resolve(process.argv[2])),null,2));
}
