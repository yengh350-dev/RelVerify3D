// Measure serialized response sizes for a reproducible project-history workload.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {fork} from "node:child_process";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {MISSION_TASKS} from "../dist/mission-catalog.js";
import {analyzeRun} from "../dist/experiment-analysis.js";

const storage=await mkdtemp(join(tmpdir(),"rv47-scale-")),port=Number(process.env.RV_QA_PORT)||4640,base="http://127.0.0.1:"+port;
const service=fork("server/index.mjs",[],{env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:storage,RV_TEST_MODE:"1"},execArgv:[],stdio:["ignore","ignore","inherit","ipc"]});
const exited=once(service,"exit");
try {
 await Promise.race([once(service,"message",{signal:AbortSignal.timeout(30000)}),exited.then(()=>{throw Error("startup failed")})]);
 async function call(path,body){
  const r=await fetch(base+"/api/v1"+path,{method:body?"POST":"GET",headers:{"X-RV-Client":"web","Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if(!r.ok) throw Error(await r.text());return (await r.json()).data;
 }
 const p=await call("/projects",{name:"固定负载",domain:"warehouse"});
 const task=MISSION_TASKS.find(t=>t.id==="wh-crossdock-merge"),config=task.config;
 const run=await call("/projects/"+p.id+"/runs",{name:task.title,config});
 let result;
 for(let i=0;i<200;i++){const row=await call("/runs/"+run.id);if(row.status==="completed"){result=row.result;break;}await wait(100);}
 assert.ok(result?.trajectory.length);
 const db=new DatabaseSync(join(storage,"platform.sqlite"));
 try {
  db.exec("BEGIN");
  const duplicate=db.prepare(`INSERT INTO runs(id,projectId,name,status,config,result,createdAt,finishedAt)
   SELECT ?,projectId,name,status,config,result,createdAt,finishedAt FROM runs WHERE id=?`);
  for(let i=1;i<120;i++) duplicate.run("fixture-"+i,run.id);
  const scenario=db.prepare("INSERT INTO scenarios VALUES(?,?,?,?,?,?)");
  for(let i=0;i<20;i++)scenario.run("config-"+i,p.id,"工序配置 "+i,JSON.stringify(config),"2026-01-01","2026-01-01");
  db.exec("COMMIT");
 }finally{db.close();}
 const older=await call("/projects/"+p.id),overview=await call("/projects/"+p.id+"/overview");
 assert.equal(overview.counts.runs,120);assert.equal(overview.counts.scenarios,20);assert.equal(overview.runs.length,5);
 assert.deepEqual(overview.runs.map(analyzeRun),older.runs.slice(0,5).map(analyzeRun));
 const bytes=x=>Buffer.byteLength(JSON.stringify(x));
 console.log(JSON.stringify({fixture:"one real crossdock result replicated to 120 saved runs, 20 saved configurations, temporary local DB",
  metric:"UTF-8 bytes of JSON data property before transport compression",legacy:bytes(older),overview:bytes(overview),
  reductionPercent:Number((100*(1-bytes(overview)/bytes(older))).toFixed(2)),recentVerdictsEqual:true},null,2));
}finally{service.kill("SIGTERM");await exited;await rm(storage,{recursive:true,force:true});}
