import test from "node:test";
import assert from "node:assert/strict";
import {inspectStations,stationConstraint,surveyMetres,displayCoordinate} from "../web/src/station-survey.ts";
import {MISSION_TASKS} from "../dist/mission-catalog.js";
import {configuredWorld} from "../dist/scenario-config.js";
import {clearance} from "../dist/mission-engine.js";
const task=id=>MISSION_TASKS.find(t=>t.id===id).config;

test("partial and ambiguous numbers cannot be committed and unit conversion preserves zero and signed sub-mm measurements",()=>{
  for (const x of ["", " ","-",".","2e","0x10","1,234","Infinity","8e309"]) assert.equal(surveyMetres(x,"mm"),null,x);
  assert.equal(surveyMetres(" －２５.２５ ","mm"),-.02525);
  assert.equal(surveyMetres("0","mm"),0);
  assert.equal(displayCoordinate(.78925,"mm"),"789.25");
});
test("moving two stations on one fixture is atomic; both correction directions retain the original source",()=>{
 const w=configuredWorld(task("wc-redock")),src=structuredClone(w.goals);
 const stage=inspectStations(w,.12,{T2:{0:"789.25"}},"mm");
 assert.equal(stage.valid,false);
 assert.equal(stage.fixturePair.source.id,"T2");assert.equal(stage.fixturePair.target.id,"T4");
 const reverse=inspectStations(w,.12,{T4:{0:"789.25"}},"mm");assert.equal(reverse.fixturePair.target.id,"T2");
 const result=inspectStations(w,.12,{T2:{0:"789.25"},T4:{0:"789.25"}},"mm");
 assert.equal(result.valid,true);assert.equal(result.goals[1].pos[0],.78925);assert.deepEqual(result.goals[1].pos,result.goals[3].pos);
 assert.deepEqual(w.goals,src);assert.deepEqual(result.goals[1].after,src[1].after);assert.deepEqual(result.goals[0],src[0]);
 assert.equal(inspectStations(w,.12,{T2:{0:""}},"m").valid,false);
});
test("survey assessment agrees with origin API clearance for a facility, including an obstruction and scene boundary",()=>{
 const c=task("wh-crossdock-merge"),w=configuredWorld(c),o=w.obstacles[0],y=w.start[1];
 for(const point of [[o.x,y,o.z],[w.size[0],y,0],...w.goals.map(g=>g.pos)]) {
   const r=stationConstraint(w,point,c.margin);
   assert.equal(r.gap,clearance(w,point,w.device,0,false));
   assert.equal(r.valid,r.gap>=c.margin);
 }
 const r=stationConstraint(w,[o.x,y,o.z],c.margin);assert.equal(r.valid,false);assert.match(r.text,/要求/);assert.ok(Number.isInteger(r.obstacleIndex));
 assert.match(stationConstraint(w,[w.size[0],y,0],c.margin).text,/场地边界 X\+/);
});

import {configChanges} from "../web/src/rerun-config.ts";
import {simulationConfigSnapshot,writeSimulationDraft,readSimulationDraft} from "../web/src/simulation-draft.ts";
test("arrival control keeps the historical default implicit and survives draft restoration with correct units",()=>{
 const c=task("wh-crossdock-merge"),old=simulationConfigSnapshot(c);
 assert.equal(Object.hasOwn(old,"arrivalTolerance_m"),false);
 assert.deepEqual(configChanges(old,{...old,arrivalTolerance_m:.1}),[]);
 const config=simulationConfigSnapshot({...c,arrivalTolerance_m:.005});
 assert.deepEqual(configChanges(old,config),[{field:"到站判定半径",before:"0.1 m",after:"0.005 m"}]);
 const values=new Map(),store={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
 assert.ok(writeSimulationDraft(store,"test",{config,name:"精确靠站",projectId:"P",source:null}));
 assert.deepEqual(readSimulationDraft(store,"test").config,config);
});
