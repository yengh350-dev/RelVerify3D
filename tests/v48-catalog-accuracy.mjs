// Audit arrival points from real server Workers, including incomplete trajectories.
import {Worker} from "node:worker_threads";
import {MISSION_TASKS} from "../dist/mission-catalog.js";
import {assessStations} from "../dist/station-accuracy.js";
import {analyzeRun} from "../dist/experiment-analysis.js";
const tasks=[];
const configurations = MISSION_TASKS.flatMap(task=>[
 {id:task.id,mode:"catalog",config:task.config},
 ...(["robot","drone"].includes(task.config.device)?[.01,.005].map(radius=>({id:task.id,mode:(radius*1000)+"mm",config:{...task.config,arrivalTolerance_m:radius}})):[])
]);
for(const task of configurations) {
  const result=await new Promise((ok,fail)=>{
    const worker=new Worker(new URL("../server/worker.mjs",import.meta.url),{workerData:{config:task.config}});
    let done=false;
    worker.on("message",msg=>{if(msg.type==="result"){done=true;ok(msg.result);}else if(msg.type==="error")fail(Error(msg.error));});
    worker.on("error",fail);worker.on("exit",code=>{if(!done)fail(Error("Worker exited with "+code));});
  });
  const measured=assessStations(result,50);
  tasks.push({id:task.id,mode:task.mode,commandedRadius_mm: task.config.arrivalTolerance_m===undefined?null:task.config.arrivalTolerance_m*1000,device:task.config.device,execution:result.metrics.status,
    constraintStatus:analyzeRun({status:"completed",config:task.config,result}).status,
    positionAcceptance:measured.status,commandedAccuracy:result.metrics.stationAccuracy??null,measured:measured.measuredCount,total:measured.totalCount,
    maxError_mm:measured.max_mm,rmsError_mm:measured.rms_mm,stations:measured.rows});
}
console.log(JSON.stringify({schema:"relverify3d.station-catalog.v1",unit:"mm",tolerance_mm:50,
  condition:"Default synthetic task configurations plus paired explicit 10mm and 5mm modes for robots/drones; model-space point measurements at arrival or arm hold. Orientation and contact are not assessed.",tasks},null,2));
