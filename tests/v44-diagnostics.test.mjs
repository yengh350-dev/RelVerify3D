import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseRun} from '../dist/run-diagnostics.js';
test('blocked links recorded error, without inventing a cause',()=>{
 const d=diagnoseRun({status:'completed',config:{},result:{metrics:{status:'blocked'},events:[{t:3,kind:'error',text:'无可行路径'}]}});
 assert.equal(d.findings[0].time,3);assert.equal(d.findings[0].evidence,'无可行路径');assert.match(d.findings[0].next,/不能确定/);
});
test('historical missing metrics do not become zero or fake events',()=>{
 const d=diagnoseRun({result:{metrics:{status:'completed'}}});assert.equal(d.tasks.length,0);assert.equal(d.coverage.engineVersion,'未记录');assert.equal(d.findings[0].time,null);
});
test('operational evidence is independent of task completion',()=>{
 const d=diagnoseRun({status:'completed',config:{device:'robot',margin:.12},result:{metrics:{status:'timeout',minClearance:.08,collisionChecksModelled:true,zoneViolationCount:2,emergencyStops:1,waitTime_s:4},events:[{t:2,kind:'interlock'}]}});
 assert.deepEqual(d.findings.map(f=>f.id),['timeout','speed','clearance','interlock','wait']);assert.equal(d.findings.find(f=>f.id==='wait').time,null);
});
test('tasks use saved IDs and service requirements; input is unchanged',()=>{
 const r={result:{world:{goals:[{id:'A',name:'交接'},{id:'B'}],operations:{serviceSeconds:{A:6}}},metrics:{completed:['A','UNKNOWN']},events:[{t:NaN},{t:-1},{t:0,kind:'service_start'}]}};
 const before=structuredClone(r),d=diagnoseRun(r);assert.deepEqual(r,before);assert.equal(d.tasks[0].completed,true);assert.equal(d.tasks[1].completed,false);assert.equal(d.tasks[1].requiredService_s,null);assert.equal(d.events.length,1);
});
