import test from "node:test";
import assert from "node:assert/strict";
import {fork} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {configuredWorld} from "../dist/scenario-config.js";

test("diagnose obstructed stations individually while run/save keep enforcing geometry", {timeout:60000},async()=>{
 const store=await mkdtemp(join(tmpdir(),"rv48-diagnostic-api-")),port=4731,base="http://127.0.0.1:"+port;
 const child=fork("server/index.mjs",[],{env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:store,RV_TEST_MODE:"1"},execArgv:[],stdio:["ignore","ignore","inherit","ipc"]});
 const exited=once(child,"exit");
 async function post(path,body,expected) {const r=await fetch(base+"/api/v1"+path,{method:"POST",headers:{"Content-Type":"application/json","X-RV-Client":"web"},body:JSON.stringify(body)}),json=await r.json();assert.equal(r.status,expected,JSON.stringify(json.error));return json.data;}
 try{
  await Promise.race([once(child,"message",{signal:AbortSignal.timeout(40000)}),exited.then(()=>{throw Error("Server stopped")})]);
  const p=await post("/projects",{name:"预检",domain:"warehouse"},201);
  const config={domain:"warehouse",device:"robot",layout:"industrial-v1",ordering:"optimal",margin:.12,dynamic:false};
  const w=configuredWorld(config),o=w.obstacles[0];config.goals=[{id:"A",name:"落在障碍内",pos:[o.x,w.start[1],o.z]},{...w.goals[0],id:"B"}];
  const report=await post("/simulation/preflight",{config},200);assert.equal(report.valid,false);assert.equal(report.tasks.length,2);
  assert.equal(report.checks.find(x=>x.id==="goal-A").status,"fail");assert.equal(report.checks.find(x=>x.id==="goal-B").status,"pass");
  const fine={...config,goals:[w.goals[0]],arrivalTolerance_m:.025};
  const accepted=await post("/projects/"+p.id+"/runs",{config:fine},202);
  assert.equal(accepted.config.arrivalTolerance_m,.025);
  const deadline=Date.now()+20000;
  let completed;
  do {
    completed=(await (await fetch(base+"/api/v1/runs/"+accepted.id)).json()).data;
    if(!["running","queued"].includes(completed.status)) break;
    await new Promise(ok=>setTimeout(ok,80));
  } while(Date.now()<deadline);
  assert.equal(completed.status,"completed",completed.error);
  assert.equal(completed.result.metrics.stationAccuracy.status,"within");
  assert.ok(completed.result.metrics.stationAccuracy.max_mm<=25);
  await post("/projects/"+p.id+"/runs",{config:{...fine,arrivalTolerance_m:0.001}},422);
  await post("/projects/"+p.id+"/runs",{config:{domain:"campus",device:"car",ordering:"exact",arrivalTolerance_m:.01}},422);
  await post("/projects/"+p.id+"/runs",{config},422);await post("/projects/"+p.id+"/scenarios",{name:"未通过",config},422);
 }finally{child.kill("SIGTERM");await exited;await rm(store,{recursive:true,force:true});}
});
