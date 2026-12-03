import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { analyzeRun } from '../dist/experiment-analysis.js';
import { verifyPaceReplay } from '../dist/pace-study.js';

export const collect = (config,mode) => new Promise((resolve,reject) => {
  const job = new Worker(new URL('../server/worker.mjs',import.meta.url),{workerData:{config,mode},execArgv:[]});
  job.on('message',msg => {if(msg.error)reject(Error(msg.error));else if(msg.result)resolve(msg.result);});
  job.once('error',reject);
  job.once('exit',code=>{if(code)reject(Error('worker exit '+code));});
});
export const configFor = id => structuredClone(MISSION_TASKS.find(t=>t.id===id).config);
async function benchmark() {
  const orders=[];
  for(const task of MISSION_TASKS.filter(t=>t.config.device!=='arm')) {
    const config=structuredClone(task.config),{study}=await collect(config,'pace');
    const candidates=[];
    for(const row of study.rows) {
      const runConfig={...config,speed:row.speed},result=await collect(runConfig),run={config:runConfig,status:'completed',result};
      const matched=await verifyPaceReplay(study,run);
      assert.equal(matched.status,'matched',task.id+' '+row.speed);
      const m=result.metrics,analysis=analyzeRun(run);assert.equal(row.eligible,analysis.eligible);
      // An independent sum over the saved motion samples checks that final elapsed
      // time and motion distance in the rehearsal match the recorded trajectory.
      const frames=result.trajectory,delta=frames.slice(1).reduce((v,f,i)=>v+f.distance-frames[i].distance,0);
      assert.ok(Math.abs(delta-m.distance)<1e-6);assert.ok(Math.abs(frames.at(-1).t-m.simTime)<1e-5);
      candidates.push({speed:row.speed,status:analysis.status,terminal:m.status,completed:m.completed.length,time_s:+m.simTime.toFixed(2),
        minimum_m:m.minClearance,overlaps:m.collisions,trajectoryFrames:frames.length,replaySHA256:result.replaySignature.sha256});
    }
    const sorted=candidates.filter(r=>r.status==='success').sort((a,b)=>a.time_s-b.time_s||a.speed-b.speed);
    const ties=sorted.filter(r=>r.time_s===sorted[0]?.time_s).map(r=>r.speed);
    assert.deepEqual(study.fastestSpeeds,ties);
    assert.equal(study.bestSpeed,ties.includes(config.speed)?config.speed:ties[0]??null);
    orders.push({task:task.id,conditions:study.conditions,fastestSpeeds:study.fastestSpeeds,bestSpeed:study.bestSpeed,candidates});
  }
  return {schema:'relverify3d.pace-catalog-check.v1',protocol:'Synthetic catalog. Each rehearsal candidate is independently rerun through the ordinary job worker. Wall-clock performance excluded. Ranking is limited to sampled speeds.',orders:orders.length,
    candidates:orders.reduce((n,t)=>n+t.candidates.length,0),allMatched:true,checkedRawReplayFrames:orders.reduce((n,t)=>n+t.candidates.reduce((v,c)=>v+c.trajectoryFrames,0),0),
    excluded:orders.reduce((n,t)=>n+t.candidates.filter(c=>c.status!=='success').length,0),results:orders};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await benchmark(),null,2));
