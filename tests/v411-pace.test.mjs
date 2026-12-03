import test from 'node:test';
import assert from 'node:assert/strict';
import { collect,configFor } from './v411-pace-benchmark.mjs';
import { candidateSpeeds,comparePaceStudy,runPaceStudy } from '../dist/pace-study.js';

test('candidate sampling keeps exact input and clips once at each boundary',()=>{
  assert.deepEqual(candidateSpeeds(.25),[.25,.3125]);assert.deepEqual(candidateSpeeds(1.5),[1.125,1.5]);
  assert.ok(candidateSpeeds(.673215431).includes(.673215431));
  for(const n of [null,NaN,0,1.51])assert.throws(()=>candidateSpeeds(n));
});
test('the same full job reproduces a bounded rehearsal, changes and absent old evidence are distinguished',async()=>{
  const config=configFor('wh-crossdock-merge'),{study}=await collect(config,'pace');
  const run={config,status:'completed',result:await collect(config)};
  assert.equal(study.rows.length,3);
  assert.equal(comparePaceStudy(JSON.parse(JSON.stringify(study)),run).status,'matched');
  const changed=structuredClone(study);changed.rows.find(r=>r.speed===config.speed).facts.stations[0].served_s+=.01;
  assert.deepEqual(comparePaceStudy(changed,run),{status:'drift',differences:['逐站交接']});
  assert.equal(comparePaceStudy(study,{...run,config:{...config,margin:.27}}).status,'conditions');
  const altered=structuredClone(study);altered.conditions.engineVersion='e'.repeat(64);
  assert.equal(comparePaceStudy(altered,run).status,'conditions');
  assert.equal(comparePaceStudy(study,{...run,result:{}}).status,'unavailable');
  assert.equal(comparePaceStudy({schema:study.schema},run).status,'invalid');
});
test('all-timeout work orders yield no recommendation and no stored replay payload',async()=>{
  const config=configFor('wh-crossdock-merge');config.goals.forEach(g=>g.service_s=120);
  const {study}=await collect(config,'pace');
  assert.equal(study.bestSpeed,null);assert.ok(study.rows.every(r=>r.facts.missionStatus==='timeout'&&!r.eligible));
  assert.ok(!JSON.stringify(study).includes('"trajectory"'));assert.ok(JSON.stringify(study).length<16000);
});
test('equal elapsed times retain the current speed among eligible candidates',async()=>{
  const c=configFor('wh-crossdock-merge'),record=await collect(c);
  const study=await runPaceStudy(c,async config=>({...record,config}));
  assert.deepEqual(study.fastestSpeeds,[.75,1,1.25]);assert.equal(study.bestSpeed,1);
});
test('rejects conditions that change between candidate runs',async()=>{
  const c=configFor('wh-crossdock-merge'),original=await collect(c);let n=0;
  await assert.rejects(runPaceStudy(c,async config=>({...original,config,engineVersion:String(n++)})),/发生变化/);
});
