import assert from "node:assert/strict";
import test from "node:test";
import {planVehicle,makeWorld,DEVICES,bicycle,Mission,clearance} from "../dist/mission-engine.js";
import {assessStations} from "../dist/station-accuracy.js";
import {MISSION_TASKS} from "../dist/mission-catalog.js";
import {configuredWorld} from "../dist/scenario-config.js";

test("near-forward and near-reverse docks require actual motion; arcs respect the wheelbase and margin",()=>{
 const w=makeWorld("campus","car");w.obstacles=[];w.dynamic.enabled=false;
 const start=[0,w.start[1],0];
 for(const [sign,steer,length] of [[1,0,.32],[-1,0,.42],[1,.44,3],[-1,-.53,2]]){
  const goal=bicycle(start,.7,sign,steer,length).pos;
  const plan=planVehicle(w,start,goal,{heading:.7});assert.ok(plan.ok);
  assert.ok(plan.controls.length);assert.ok(plan.length>0);
  let p=start,h=.7;
  for(const c of plan.controls){assert.ok(Math.abs(c.steer)<=DEVICES.car.maxSteer);
   for(let i=0;i<40;i++){const next=bicycle(p,h,c.sign,c.steer,c.distance/40);p=next.pos;h=next.heading;assert.ok(clearance(w,p,"car",0)>=.12);}
  }
  assert.ok(Math.hypot(...p.map((v,i)=>v-goal[i]))<1e-6);
 }
 w.obstacles=[{x:.25,z:0,sx:.1,sz:.1,h:2}];assert.equal(planVehicle(w,start,[.4,start[1],0]).ok,false);
});
test("terminal correction cannot cut through equipment, and paths preserve executable controls",()=>{
 const w=makeWorld("campus","car");w.dynamic.enabled=false;
 w.obstacles=[{x:0,z:0,sx:1,sz:2,h:2}];const y=w.start[1],start=[-4,y,0],goal=[4,y,0];
 const r=planVehicle(w,start,goal);assert.ok(r.ok);let p=start,h=0;
 for(const c of r.controls){const steps=Math.ceil(c.distance/.025);for(let i=0;i<steps;i++){
  const q=bicycle(p,h,c.sign,c.steer,c.distance/steps);p=q.pos;h=q.heading;assert.ok(clearance(w,p,"car",0)>=.12-1e-7);
 }}assert.ok(Math.hypot(...p.map((v,i)=>v-goal[i]))<1e-6);
});
test("station audit distinguishes numerical threshold, missing observations, repeats, and legacy data",()=>{
 const g={id:"a",name:"a",pos:[0,0,0]},e={goalId:"a",phase:"station-arrival",time_s:2,position_m:[.003,.004,0]};
 const r={world:{goals:[g]},stationObservations:[e]};
 assert.equal(assessStations(r,5).status,"within");assert.equal(assessStations(r,4.9999).status,"outside");
 assert.equal(assessStations({...r,stationObservations:[]},5).status,"partial");
 assert.equal(assessStations({...r,stationObservations:[e,e]},5).status,"partial");
 assert.equal(assessStations({...r,stationObservations:undefined},5).status,"unavailable");
 assert.equal(assessStations({...r,stationObservations:[e,{...e,goalId:"other"}]},5).status,"inconsistent");
 assert.throws(()=>assessStations(r,NaN));assert.throws(()=>assessStations(r,0));
});
test("arm holds are sampled at the work point before retreat, and independently of low-rate replay",()=>{
 const task=MISSION_TASKS.find(t=>t.config.device==="arm"),m=new Mission(configuredWorld(task.config),task.config);
 m.start();while(m.status==="running")m.tick(.05);
 const a=assessStations({config:task.config,world:m.world,stationObservations:m.stationObservations},.001);
 assert.equal(a.status,"within");assert.equal(a.measuredCount,m.world.goals.length);
 assert.notDeepEqual(m.pos,a.rows.at(-1).position_m);
});

test("an identical station ID cannot hide a changed requested position in a comparison",async()=>{
 const {analyzeRun}=await import("../dist/experiment-analysis.js");
 const r={status:"completed",config:{device:"robot",goals:[{id:"A",pos:[1,.35,0]}]},
   result:{world:{goals:[{id:"A",pos:[1.1,.35,0]}]},metrics:{status:"completed",completed:["A"]}}};
 const a=analyzeRun(r);assert.equal(a.status,"unknown");assert.match(a.label,/坐标/);assert.equal(a.eligible,false);
});
