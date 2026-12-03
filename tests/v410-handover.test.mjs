import test from 'node:test';
import assert from 'node:assert/strict';
import {collectRun,copyTemplate} from './v410-handover-benchmark.mjs';
import {reviewHandovers} from '../dist/handover-review.js';
import {analyzeRun} from '../dist/experiment-analysis.js';

const baseline=await collectRun({...copyTemplate(),ordering:'listed'});
test('four real worker handovers chain actual poses, timestamps, dwell, distance and the original arrival samples',()=>{
  const {result}=baseline, m=result.metrics, review=reviewHandovers(baseline);
  assert.equal(review.status,'verified');assert.equal(analyzeRun(baseline).eligible,true);
  assert.deepEqual(m.completed,['T1','T2','T3','T4']);assert.deepEqual(review.rows.map(r=>r.required_s),[4,6,5,4]);
  for(const [i,row] of review.rows.entries()){
    const hit=result.stationObservations.find(e=>e.goalId===row.toId);
    assert.deepEqual(row.start_m,i?review.rows[i-1].end_m:result.world.start);
    assert.equal(row.start_s,i?review.rows[i-1].end_s:0);assert.deepEqual(row.end_m,hit.position_m);
    assert.equal(row.arrival_s,hit.time_s);assert.ok(Math.abs(row.served_s-row.required_s)<1e-8);
  }
  assert.ok(Math.abs(m.distance-review.rows.reduce((n,r)=>n+r.length_m,0))<1e-8);
  assert.ok(Math.abs(m.simTime-review.rows.at(-1).end_s)<1e-8);
});
test('fixed aggregate 19s cannot compensate a short first handover with longer dwell at the second',()=>{
  const changed=structuredClone(baseline), m=changed.result.metrics;
  m.handovers[0].served_s-=1;m.handovers[0].end_s-=1;
  m.handovers[1].start_s-=1;m.handovers[1].arrival_s-=1;m.handovers[1].served_s+=1;
  changed.result.stationObservations.find(o=>o.goalId==='T2').time_s-=1;
  assert.ok(Math.abs(m.handovers.reduce((n,r)=>n+r.served_s,0)-19)<1e-8);
  const review=reviewHandovers(changed);
  assert.equal(review.status,'short-service');assert.equal(review.issue,'T1');assert.equal(analyzeRun(changed).eligible,false);
});
test('changing a timestamp, a connecting pose or listed sequence invalidates the handover witness',()=>{
  for(const mutate of [rows=>{rows[1].start_s+=.1},rows=>{rows[1].start_m[0]+=.1},rows=>rows.reverse()]){
    const r=structuredClone(baseline);mutate(r.result.metrics.handovers);
    assert.equal(reviewHandovers(r).status,'inconsistent');assert.equal(analyzeRun(r).eligible,false);
  }
});
test('an actual timeout retains the unfinished station, while zero seconds overrides the workcell default',async()=>{
  const c=copyTemplate();c.ordering='listed';c.goals.forEach(g=>g.service_s=120);
  const timeout=await collectRun(c);assert.equal(timeout.result.metrics.status,'timeout');
  const partial=reviewHandovers(timeout);assert.equal(partial.status,'partial');assert.equal(partial.rows.at(-1).complete,false);
  assert.ok(partial.rows.at(-1).served_s>0 && partial.rows.at(-1).served_s<120);
  assert.equal(analyzeRun(timeout).eligible,false);
  const noStop=copyTemplate();noStop.ordering='listed';noStop.goals[0].service_s=0;
  const zero=await collectRun(noStop),review=reviewHandovers(zero);
  assert.equal(review.status,'verified');assert.equal(review.rows[0].required_s,0);assert.equal(review.rows[0].served_s,0);
  assert.deepEqual(review.rows.slice(1).map(r=>r.required_s),[6,5,4]);
});
test('absent historic counters remain unavailable and an explicitly modern damaged record is not ranked',()=>{
  const historic=structuredClone(baseline);delete historic.result.metrics.handovers;historic.result.schemaVersion=5;
  historic.config.ordering='exact';
  assert.equal(reviewHandovers(historic).status,'unavailable');assert.equal(analyzeRun(historic).eligible,true);
  historic.result.schemaVersion=6;assert.equal(analyzeRun(historic).eligible,false);
});
test('a coherent chain cannot certify a false station arrival or contradict the recorded effective service schedule',()=>{
  for(const compact of [false,true]){
    const run=structuredClone(baseline);
    if(compact)delete run.result.stationObservations;
    run.result.metrics.handovers[2].end_m[0]+=1;run.result.metrics.handovers[3].start_m[0]+=1;
    assert.equal(reviewHandovers(run).status,'inconsistent');assert.equal(analyzeRun(run).eligible,false);
  }
  for(const alter of [
    r=>{r.result.metrics.handovers[0].arrival_s-=.1;},
    r=>{r.result.stationObservations.push(structuredClone(r.result.stationObservations[0]));},
    r=>{r.result.stationObservations.shift();},
    r=>{r.result.world.goals[0].service_s=3;r.config.goals[0].service_s=3;},
  ]){
    const r=structuredClone(baseline);alter(r);assert.equal(reviewHandovers(r).status,'inconsistent');assert.equal(analyzeRun(r).eligible,false);
  }
});

test('vehicle policy comparisons expose the distinct handover controller', async () => {
  const {compareRuns} = await import('../dist/experiment-analysis.js');
  const reports = ['listed','euclidean'].map(ordering => ({config:{device:'car',ordering}}));
  const result = compareRuns(reports);
  assert.equal(result.ranked,false);
  assert.ok(result.differences.some(d => d.field === 'vehicleHandoverControl'));
});
