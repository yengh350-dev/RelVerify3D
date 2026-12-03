import test from "node:test";
import assert from "node:assert/strict";
import {fork} from "node:child_process";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {MISSION_TASKS} from "../dist/mission-catalog.js";
import {RELATION_TASKS} from "../dist/relation-catalog.js";
test("shift review, compact overview and persistent rerun lineage on a live project", {timeout:90000},async()=>{
 const store=await mkdtemp(join(tmpdir(),"rv47-project-")),port=4588,base="http://127.0.0.1:"+port;
 const child=fork("server/index.mjs",[],{env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:store,RV_TEST_MODE:"1"},execArgv:[],stdio:["ignore","ignore","inherit","ipc"]});
 const exited=once(child,"exit");
 async function api(path,status,body,key) {
  const r=await fetch(base+"/api/v1"+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","X-RV-Client":"web",...(key?{"Idempotency-Key":key}:{})},body:body?JSON.stringify(body):undefined});
  const json=await r.json();assert.equal(r.status,status,JSON.stringify(json.error));return json.data;
 }
 try {
  await Promise.race([once(child,"message",{signal:AbortSignal.timeout(30000)}),exited.then(()=>{throw Error("startup failed")})]);
  const p=await api("/projects",201,{name:"测量班组",domain:"campus"}), other=await api("/projects",201,{name:"其他项目",domain:"solar"});
  const prefix="/projects/"+p.id,task=MISSION_TASKS.find(t=>t.id==="cp-counterflow"),config=task.config;
  const parent=await api(prefix+"/runs",202,{name:task.title,config});
  const input={name:"排除移动障碍",config:{...config,dynamic:false},sourceRunId:parent.id};
  const run=await api(prefix+"/runs",202,input,"new-intent");
  assert.equal(run.sourceRunId,parent.id);assert.equal((await api(prefix+"/runs",202,input,"new-intent")).id,run.id);
  await api(prefix+"/runs",409,{...input,sourceRunId:null},"new-intent");
  await api("/projects/"+other.id+"/runs",422,input);
  const batch=await api(prefix+"/runs/batch",202,{...input,orderings:["exact","optimal"]});
  assert.ok(batch.runs.every(r=>r.sourceRunId===parent.id));
  const rel=RELATION_TASKS.find(t=>t.config.change==="removed");
  const check=await api(prefix+"/relation-checks",201,rel.config);
  assert.equal(check.result.outcome,"inconclusive");
  const until=Date.now()+45000;
  let full;
  do {full=await api("/runs/"+parent.id,200);if(full.status==="completed")break;await wait(100);}while(Date.now()<until);
  assert.equal(full.result.clearanceEpisodes.length,0);
  assert.ok(full.result.metrics.minClearance>=config.margin);
  assert.equal((await api("/runs/"+run.id+"?view=comparison",200)).sourceRunId,parent.id);
  const listing=await api(prefix+"/handoff",200);
  assert.equal(listing.total,5);assert.ok(listing.rows.some(r=>r.id===parent.id && !r.attention && r.status==="success"));
  assert.ok(listing.rows.some(r=>r.id===check.id && r.attention && r.status==="inconclusive"));
  assert.equal((await api("/projects/"+other.id+"/handoff",200)).total,0);
  const ov=await api(prefix+"/overview",200),old=await api(prefix,200);
  assert.equal(ov.counts.runs,4);assert.equal(ov.runs.find(r=>r.id===parent.id).result.metrics.collisions,0);
  assert.ok(!("trajectory" in ov.runs.find(r=>r.id===parent.id).result));
  assert.ok(Buffer.byteLength(JSON.stringify(ov))<Buffer.byteLength(JSON.stringify(old)));
  await api(prefix+"/handoff?hours=10",422);await api(prefix+"/handoff?cursor=bad",422);
 }finally{child.kill("SIGTERM");await exited;await rm(store,{recursive:true,force:true});}
});
