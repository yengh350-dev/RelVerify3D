import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeRun,compareRuns} from '../dist/experiment-analysis.js';
import {compareObservationStrategies} from '../dist/relation-strategy-comparison.js';
import {RELATION_TASKS} from '../dist/relation-catalog.js';
import {METRIC_VERSION} from '../dist/mission-engine.js';

function experiment(goals) {
  return {id:'one',status:'completed',config:{domain:'warehouse',device:'robot',speed:1,margin:.12,dynamic:false,ordering:'optimal',goals},
    result:{source:'server-worker',engine:'kinematic',engineVersion:'v46',step_s:.05,schemaVersion:5,
      world:{goals:structuredClone(goals),size:[42,30],start:[0,.35,0],geometryHash:'a'.repeat(64)},
      metrics:{completed:goals.map(g=>g.id),status:'completed',collisionChecksModelled:true,distance:5,simTime:5,
        collisions:0,minClearance:.3,planningMS:2,expanded:10,metricVersion:METRIC_VERSION}}};
}
test('completion, stored prerequisites and source provenance play separate roles in research comparisons',()=>{
  const goals=[{id:'A',name:'接货',pos:[0,.35,1]},{id:'B',name:'放行',pos:[1,.35,0],after:['A']}];
  const one=experiment(goals), two=structuredClone(one);two.id='two';two.config.templateId='derived';
  assert.equal(compareRuns([one,two]).ranked,true);
  two.result.metrics.completed.reverse();
  assert.equal(analyzeRun(two).eligible,false);
  two.result.metrics.completed.reverse();delete two.result.world.goals[1].after;
  assert.equal(analyzeRun(two).status,'unknown');
  delete two.config.goals[1].after;
  const result=compareRuns([one,two]);assert.equal(result.ranked,false);
  assert.ok(result.differences.some(d=>d.field==='workflow'));
});
test('five policies use identical input, retain explicit abstention and can be reproduced',()=>{
  for(const task of RELATION_TASKS){
    const result=compareObservationStrategies(task.config), second=compareObservationStrategies(task.config);
    assert.deepEqual(second,result);
    assert.equal(result.rows.length,5);
    for(const row of result.rows) {
      assert.ok(row.steps<=task.config.budget);assert.equal(row.views.length,row.steps);
      if(row.outcome!=='verified'){assert.equal(row.confirmedId,null);assert.equal(row.matchesTruth,null);}
    }
    assert.equal(result.rows.find(r=>r.strategy==='stale').steps,0);
  }
});
