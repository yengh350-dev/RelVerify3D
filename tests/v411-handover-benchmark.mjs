// node tests/v411-handover-benchmark.mjs /path/to/archived/4.10
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {collectRun,copyTemplate} from './v410-handover-benchmark.mjs';
import {reviewHandovers} from '../dist/handover-review.js';

export const damagedCases = {
  'total distance':r=>{r.metrics.distance+=7;},
  'total work':r=>{r.metrics.serviceTime_s+=7;},
  'total time':r=>{r.metrics.simTime+=7;},
  'missing stop frame':r=>{r.trajectory.pop();},
  'incorrect stop pose':r=>{r.trajectory.at(-1).pos[0]+=.45;},
  'wrong frame clock':r=>{r.trajectory.at(-1).t-=.05;},
  'wrong frame distance':r=>{r.trajectory.at(-1).distance+=1;},
  'wrong frame work':r=>{r.trajectory.at(-1).serviceTime_s-=1;},
  'wrong frame remaining work':r=>{r.trajectory.at(-1).serviceRemaining_s+=1;},
  'wrong frame completion':r=>{r.trajectory.at(-1).completed.reverse();},
  'wrong frame destination':r=>{r.trajectory.at(-1).targetId='T4';},
  'unaccounted pending dependency':r=>{r.world.goals[3].after=['X'];},
};
export function timeoutOrder(seconds=120) {
  const c=copyTemplate();c.ordering='listed';c.goals.forEach(g=>g.service_s=seconds);return c;
}
export function stoppedBeforeDispatch(withPrior=true) {
  const start=[-32,.8,-24],blocked={id:'B',name:'路口交接',pos:[0,.8,22]};
  return {domain:'campus',device:'car',speed:1,margin:.12,ordering:'listed',dynamic:true,
    goals:[...(withPrior?[{id:'A',name:'原地核验',pos:start,service_s:.05}]:[]),blocked,{id:'C',name:'归档',pos:start,after:['B']}]};
}
async function benchmark(archive) {
  const previousFile=join(archive,'dist/handover-review.js');
  const previous=(await import(pathToFileURL(previousFile))).reviewHandovers;
  const source=await collectRun(timeoutOrder(),archive);
  const results=[];
  for(const [condition,mutate] of Object.entries(damagedCases)) {
    const run=structuredClone(source);mutate(run.result);
    const before=previous(run),after=reviewHandovers(run);
    assert.equal(before.status,'partial',condition);assert.equal(after.status,'inconsistent',condition);
    results.push({condition,previous:before.status,current:after.status,reason:after.problem});
  }
  const controls=[];
  for(const [kind,c] of [['service deadline',timeoutOrder()],['between stops',stoppedBeforeDispatch()],['before departure',stoppedBeforeDispatch(false)]]) {
    const run=await collectRun(c,archive), outcome=reviewHandovers(run);
    assert.equal(outcome.status,'partial',kind);assert.notEqual(outcome.stop.terminalFrame_s,null);
    controls.push({kind,missionStatus:run.result.metrics.status,completed:run.result.metrics.completed,...outcome.stop});
  }
  const hash=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
  return {schema:'relverify3d.stopped-workorder-benchmark.v1',
    scope:'Re-interpretation of identical archived 4.10 worker records. The 12 controlled perturbations each change one saved field. Three unmodified stopped runs are separate positive controls; no field measurements.',
    previousReviewHash:await hash(previousFile),currentReviewHash:await hash(new URL('../dist/handover-review.js',import.meta.url)),
    silentDiscrepanciesBefore:results.filter(x=>x.previous==='partial').length,discrepanciesIdentified:results.filter(x=>x.current==='inconsistent').length,results,controls};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.ok(process.argv[2],'Pass the archived 4.10 project root');console.log(JSON.stringify(await benchmark(resolve(process.argv[2])),null,2));
}
