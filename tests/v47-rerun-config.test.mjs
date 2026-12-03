import assert from 'node:assert/strict';
import test from 'node:test';
import {historicalConfig,configChanges,fingerprintStatus} from '../web/src/rerun-config.ts';

const base={domain:'warehouse',layout:'industrial-v1',facility:'crossdock',device:'robot',ordering:'optimal',dynamic:false,speed:.85,
  goals:[{id:'T1',name:'西线',pos:[-16,.2,-6]}, {id:'T2',name:'东线',pos:[16,.2,-6]}, {id:'T3',name:'汇流',pos:[0,.2,0],after:['T1','T2']}]};
test('reruns freeze historical executed goals, preserve explicit requests and never mutate the source',()=>{
  const {goals,...request}=base;
  const config=historicalConfig({config:request,result:{world:{goals}}});
  assert.deepEqual(config,base);config.goals[2].after.pop();assert.deepEqual(goals[2].after,['T1','T2']);
  const explicit=historicalConfig({config:base,result:{world:{goals:[]}}});
  assert.deepEqual(explicit,base);
  assert.deepEqual(historicalConfig({config:request}),request);
});
test('field changes show step coordinates, action, dependencies and order, ignoring key and prerequisite order',()=>{
  const draft=structuredClone(base);
  draft.goals[2].after.reverse();
  assert.deepEqual(configChanges(base,draft),[]);
  draft.goals[2].pos=[0,.2,3.25];draft.goals[2].after=['T1'];draft.goals[2].action='inspect';
  draft.dynamic=true;draft.goals.reverse();
  const rows=configChanges(base,draft);assert.deepEqual(rows.map(r=>r.field),['移动障碍','任务点列表','T3 坐标 (X / Y / Z)','T3 前置工序','T3 工位动作']);
  assert.equal(rows[2].after,'0 / 0.2 / 3.25 m');assert.equal(rows[3].before,'T1、T2');
});
test('new history with one changed field and insufficient old fingerprint evidence are distinguished',()=>{
  const draft={...base,dynamic:true,reset:234,templateId:'wh-crossdock-merge'};
  assert.deepEqual(configChanges(base,draft),[{field:'移动障碍',before:'关闭',after:'开启'}]);
  assert.equal(fingerprintStatus(undefined,undefined),'记录不足');
  assert.equal(fingerprintStatus('a'.repeat(64),'b'.repeat(64)),'有变化');
  assert.equal(fingerprintStatus('a'.repeat(64),'a'.repeat(64)),'一致');
});
