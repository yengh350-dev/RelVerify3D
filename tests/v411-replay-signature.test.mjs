import test from 'node:test';
import assert from 'node:assert/strict';
import {collect,configFor} from './v411-pace-benchmark.mjs';
import {comparePaceStudy,verifyPaceReplay} from '../dist/pace-study.js';
import {measureReplay} from '../dist/replay-signature.js';

const config=configFor('wh-crossdock-merge');
const [result,{study}] = await Promise.all([collect(config),collect(config,'pace')]);
const run={config,result},mid=Math.floor(result.trajectory.length/2);

test('worker rehearsal streams the same hash and frame count as all records in the ordinary job',async()=>{
  const row=study.rows.find(row=>row.speed===config.speed);
  assert.equal(row.replaySignature.frameCount,result.trajectory.length);
  assert.deepEqual(result.replaySignature,row.replaySignature);
  assert.deepEqual(await measureReplay(JSON.parse(JSON.stringify(result.trajectory))),row.replaySignature);
  assert.equal((await verifyPaceReplay(study,run)).status,'matched');
  assert.ok(study.rows.every(r=>!Object.hasOwn(r,'trajectory')));
});
test('identical station results with an altered interior pose, clock, sample order or service state cannot match',async()=>{
  for(const change of [
    frames=>frames[mid].pos[0]+=.25,frames=>frames[mid].heading+=.01,
    frames=>frames[mid].t+=.01,frames=>frames[mid].operationPhase='damaged',
    frames=>frames.splice(mid,1),frames=>{[frames[mid],frames[mid+1]]=[frames[mid+1],frames[mid]];},
  ]){
    const tampered=structuredClone(run);change(tampered.result.trajectory);
    assert.equal(comparePaceStudy(study,tampered).status,'matched');
    const verified=await verifyPaceReplay(study,tampered);
    assert.equal(verified.status,'drift');assert.deepEqual(verified.differences,['采样轨迹与试跑不同','原始轨迹帧与保存的指纹不符']);
  }
});
test('irrelevant fields and key ordering do not affect trajectory meaning; an edited recording digest cannot attest the frames',async()=>{
  const altered=structuredClone(run);
  altered.result.trajectory[mid]=Object.fromEntries(Object.entries(altered.result.trajectory[mid]).reverse());
  altered.result.trajectory[mid].operatorComment='质检备注';
  assert.equal((await verifyPaceReplay(study,altered)).status,'matched');
  altered.result.replaySignature.sha256='0'.repeat(64);
  const audit=await verifyPaceReplay(study,altered);
  assert.equal(audit.status,'drift');assert.deepEqual(audit.differences,['原始轨迹帧与保存的指纹不符']);
});
test('historic, partial, malformed and mismatched conditions have distinct evidence verdicts',async()=>{
  const historical=structuredClone(study);historical.rows.forEach(row=>delete row.replaySignature);
  assert.equal((await verifyPaceReplay(historical,run)).status,'legacyReplay');
  const older=structuredClone(run);delete older.result.replaySignature;assert.equal((await verifyPaceReplay(study,older)).status,'legacyReplay');
  const compact=structuredClone(run);delete compact.result.trajectory;assert.equal((await verifyPaceReplay(study,compact)).status,'unavailable');
  const bad=structuredClone(study);bad.rows.find(r=>r.speed===config.speed).replaySignature.sha256='x';
  assert.equal((await verifyPaceReplay(bad,run)).status,'invalid');
  const changed=structuredClone(run);changed.config.margin+=.1;assert.equal((await verifyPaceReplay(study,changed)).status,'conditions');
});
