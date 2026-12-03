import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const sha=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
async function measure(root){
 const moduleURL=file=>pathToFileURL(resolve(root,"dist",file));
 const {Mission,planVehicle,makeWorld,DEVICES}=await import(moduleURL("mission-engine.js"));
 const {configuredWorld}=await import(moduleURL("scenario-config.js")), {MISSION_TASKS}=await import(moduleURL("mission-catalog.js"));
 const tasks=[];
 for(const task of MISSION_TASKS.filter(t=>t.config.device==="car")){
   const m=new Mission(configuredWorld(task.config),task.config),points=[];
   // Use the existing arrival event in both releases. Do not estimate from replay frames.
   const original=m.event;m.event=function(kind,...args){
     if(kind==="arrive")points.push({goalId:this.target.id,error_m:Math.hypot(...this.pos.map((v,i)=>v-this.target.pos[i]))});
     return original.call(this,kind,...args);
   };
   m.start();while(m.status==="running")m.tick(.05);
   assert.equal(m.status,"completed");tasks.push({id:task.id,points,overlapEpisodes:m.collisions});
 }
 const empty=makeWorld("campus","car");empty.obstacles=[];empty.dynamic.enabled=false;
 const errors=[];
 for(const heading of [-2.4,-.5,1.1,2.8])for(const travel of [-3.1,-.47,.29,2.65])for(const k of [-.22,0,.19]){
   // Analytic circular target with independent local-to-world transformation.
   const d=k?Math.sin(k*travel)/k:travel,z=k?(1-Math.cos(k*travel))/k:0;
   const start=[2,empty.start[1],-1],goal=[2+d*Math.cos(heading)-z*Math.sin(heading),start[1],-1+d*Math.sin(heading)+z*Math.cos(heading)];
   const r=planVehicle(empty,start,goal,{heading,margin:.12});assert.ok(r.ok);let x=start[0],y=start[2],h=heading;
   for(const c of r.controls){const curvature=Math.tan(c.steer)/DEVICES.car.wheelbase,ds=c.distance*c.sign;
     const along=curvature?Math.sin(curvature*ds)/curvature:ds,lateral=curvature?2*Math.sin(curvature*ds/2)**2/curvature:0;
     x+=Math.cos(h)*along-Math.sin(h)*lateral;y+=Math.sin(h)*along+Math.cos(h)*lateral;h+=curvature*ds;
   }
   errors.push(Math.hypot(x-goal[0],y-goal[2]));
 }
 errors.sort((a,b)=>a-b);
 return {missionEngineSHA256:sha(resolve(root,"dist/mission-engine.js")),tasks,
   openSpace:{completed:errors.length,within1mm:errors.filter(e=>e<=.001).length,p95_m:errors[Math.ceil(.95*errors.length)-1],max_m:errors.at(-1)}};
}
const result={definition:"Metric model coordinates; terminal yaw unconstrained. Two original campus vehicle tasks. Separate open-space geometric sweep of 4 headings × 4 signed travel lengths × 3 curvatures; commanded controls integrated independently."};
if(process.argv[2])result.previous=await measure(resolve(process.argv[2]));
result.current=await measure(resolve(import.meta.dirname,".."));
console.log(JSON.stringify(result,null,2));
