import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {MISSION_TASKS} from '../dist/mission-catalog.js';
import {assessShiftCapacity,assessFieldSamples} from '../dist/shift-capacity.js';

const scenarios=['wh-crossdock-merge','wh-quarantine-detour','mf-kit-join'];
const rows=[];
for(const taskId of scenarios){
  const config=structuredClone(MISSION_TASKS.find(k=>k.id===taskId).config);
  const result=await new Promise((ok,no)=>{
    const w=new Worker(new URL('../server/worker.mjs',import.meta.url),{workerData:{config},execArgv:[]});
    w.on('message',m=>{if(m.result)ok(m.result);if(m.error)no(Error(m.error));});
    w.once('error',no);
  });
  const run={id:taskId,status:'completed',config,result};
  const inputs={shiftMinutes:480,reserveMinutes:45,unitsPerOrder:4,targetUnits:680,mode:'repeat',resetSeconds:45,delayPercent:20};
  const shift=assessShiftCapacity(run,inputs);
  assert.ok(shift.nominal,shift.reason);
  for(const [scenario,scale] of [[shift.nominal,1],[shift.conservative,1.2]]){
    let elapsed=0,orders=0;
    while(elapsed+(orders?inputs.resetSeconds:0)*scale+shift.orderSeconds*scale<=shift.availableSeconds+1e-8){
      elapsed+=(orders?inputs.resetSeconds:0)*scale+shift.orderSeconds*scale;orders++;
    }
    assert.equal(orders,scenario.orders);assert.ok(Math.abs(elapsed-scenario.usedSeconds)<1e-6);
  }
  // Distinguish independent stopwatch input examples from actual site observations.
  const exampleSamples=[{orderSeconds:Math.ceil(shift.orderSeconds*1.15),resetSeconds:50},{orderSeconds:Math.ceil(shift.orderSeconds*1.1),resetSeconds:55}];
  rows.push({taskId,conditions:{geometryHash:result.world.geometryHash,engineVersion:result.engineVersion},
    completedStations:result.metrics.completed,shift,exampleOnly:{samples:exampleSamples,interpretation:assessFieldSamples(shift,exampleSamples)}});
}
const algorithmSHA256=createHash('sha256').update(await readFile(new URL('../dist/shift-capacity.js',import.meta.url))).digest('hex');
console.log(JSON.stringify({schema:'relverify3d.shift-capacity-check.v1',algorithmSHA256,
  method:'Three synthetic catalog jobs executed by the normal server worker. Independently accumulated complete batches at nominal and stressed times. Shift demand, return times and example stopwatch readings are hypothetical pilot inputs. No physical-site throughput is measured.',rows},null,2));
