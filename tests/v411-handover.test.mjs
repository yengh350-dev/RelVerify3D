import test from 'node:test';
import assert from 'node:assert/strict';
import {collectRun} from './v410-handover-benchmark.mjs';
import {damagedCases,stoppedBeforeDispatch,timeoutOrder} from './v411-handover-benchmark.mjs';
import {reviewHandovers} from '../dist/handover-review.js';
import {analyzeRun} from '../dist/experiment-analysis.js';

const timeout = await collectRun(timeoutOrder());
test('time limit during service keeps measured remaining work, terminal event and pending dependencies',()=>{
  const r=reviewHandovers(timeout),terminal=timeout.result.trajectory.at(-1);
  assert.equal(r.status,'partial');assert.equal(r.stop.phase,'at-station');assert.equal(r.stop.activeId,'T3');
  assert.equal(r.stop.terminalFrame_s,terminal.t);assert.ok(Math.abs(r.stop.remainingAtActive_s-terminal.serviceRemaining_s)<1e-6);
  assert.ok(Math.abs(r.stop.remainingAtActive_s-67.65)<1e-6);
  assert.deepEqual(r.stop.unstarted.map(s=>[s.id,s.missingPredecessors]),[['T4',['T3']]]);
  assert.equal(r.stop.events.length,1);assert.equal(r.stop.events[0].text,timeout.result.events.at(-1).text);
});
test('the compact ledger reconciles clocks, distances and work without inventing a stop event or a replay frame',()=>{
  const run=structuredClone(timeout);delete run.result.trajectory;delete run.result.events;delete run.result.stationObservations;
  const r=reviewHandovers(run);
  assert.equal(r.status,'partial');assert.deepEqual(r.stop.events,[]);assert.equal(r.stop.terminalFrame_s,null);
  assert.equal(analyzeRun(run).status,'incomplete');
  run.result.metrics.serviceTime_s-=1;assert.equal(reviewHandovers(run).problem,'totals');assert.equal(analyzeRun(run).status,'unknown');
});
test('twelve single-field negative controls cannot produce a reconciled partial ledger',()=>{
  for(const [kind,damage] of Object.entries(damagedCases)){
    const run=structuredClone(timeout);damage(run.result);assert.equal(reviewHandovers(run).status,'inconsistent',kind);assert.equal(analyzeRun(run).status,'unknown',kind);
  }
});
test('a terminal snapshot still pointing at the previous station does not assign that station twice',async()=>{
  for(const prior of [true,false]){
    const run=await collectRun(stoppedBeforeDispatch(prior)),review=reviewHandovers(run);
    assert.equal(run.result.metrics.status,'blocked');assert.equal(review.status,'partial');
    assert.equal(review.stop.activeId,null);assert.equal(review.stop.nextListedId,'B');
    assert.equal(review.stop.phase,prior?'between-stations':'before-first');
    assert.deepEqual(review.stop.unstarted.map(s=>[s.id,s.missingPredecessors]),[['B',[]],['C',['B']]]);
    assert.equal(review.stop.terminalFrame_s,prior ? .1 : 0);assert.equal(review.stop.events.length,1);
  }
});
test('an earlier error cannot be offered as the reason for the terminal stop',()=>{
  const run=structuredClone(timeout);run.result.events=[{t:2,kind:'error',text:'earlier event'}];
  const review=reviewHandovers(run);assert.equal(review.status,'partial');assert.deepEqual(review.stop.events,[]);
});
test('legacy or cancelled jobs without measured counters have no invented station record',()=>{
  const run=structuredClone(timeout);delete run.result.metrics.handovers;run.result.schemaVersion=5;
  assert.equal(reviewHandovers(run).status,'unavailable');assert.equal(reviewHandovers(run).stop,undefined);
  assert.equal(analyzeRun(run).status,'incomplete');
  const cancelled={status:'cancelled',config:run.config};assert.equal(analyzeRun(cancelled).status,'incomplete');assert.equal(reviewHandovers(cancelled).stop,undefined);
});
