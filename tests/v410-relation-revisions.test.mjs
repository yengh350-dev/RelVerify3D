import assert from 'node:assert/strict';
import test from 'node:test';
import {createScene,parseQuery,mutateScenario,createSession,advanceSession,conclude,runEpisode,currentViewIds,chooseView,sense,VIEWS} from '../dist/engine.js';
import {suggestEvidenceViews} from '../dist/relation-followup.js';
import {RELATION_TASKS} from '../dist/relation-catalog.js';

const cfg=RELATION_TASKS.find(t=>t.id==='rel-receiving-intake').config;
const query=parseQuery(cfg.query),before=createScene(cfg.scene),changed=mutateScenario(before,'both-moved',cfg.seed,query);
const event=mutateScenario(before,'handover',cfg.seed,query);

test('an announced handover invalidates earlier observations even at a one-observation budget',()=>{
  const first=runEpisode(before,event,query,'joint',1,cfg.seed,['V01']);
  assert.equal(first.answered,false);assert.equal(first.outcome,'inconclusive');
  assert.deepEqual(conclude(first.run).fresh,[]);assert.equal(first.run.sceneVersion,2);
  const step=first.run.steps[0];
  assert.equal(step.sceneVersion,1);
  assert.ok(step.beliefs.filter(o=>o.status==='seen').length>0);
  assert.deepEqual(step.observations,sense(before,VIEWS[0],1));
  assert.deepEqual(currentViewIds(first.run),[]);
  assert.ok(suggestEvidenceViews(first.run,conclude(first.run)).some(r=>r.view.id==='V01'));
  assert.ok(first.run.revisionNotices[0].expiredIds.includes('p1'));
  const extended=advanceSession({...first.run,budget:2},event,'V01');
  assert.deepEqual(extended.used,['V01','V01']);assert.equal(extended.steps[1].sceneVersion,2);
  assert.deepEqual(extended.steps[1].observations,sense(changed,VIEWS[0],2));
  assert.deepEqual(extended.steps[0],first.run.steps[0]);assert.deepEqual(first.run.used,['V01']);
  assert.throws(()=>runEpisode(before,event,query,'joint',3,cfg.seed,['V01','V01','V01']),RangeError);
});
test('direct input revisions cannot splice a former unique match with later evidence',()=>{
  const start=createSession(before,query,'joint',4,cfg.seed),a=advanceSession(start,before,'V01');
  const exhausted=advanceSession({...a,budget:1},changed);
  assert.equal(exhausted.steps.length,1);assert.deepEqual(conclude(exhausted).fresh,[]);
  const b=advanceSession(a,changed,'V02');
  assert.equal(conclude(b).status,'inconclusive');assert.deepEqual(conclude(b).fresh,[]);
  assert.equal(b.revisionNotices.length,1);assert.deepEqual(currentViewIds(b),['V02']);
  assert.deepEqual(b.used,['V01','V02']);assert.deepEqual(a.used,['V01']);
  assert.throws(()=>advanceSession(b,before,'V03'),/场地版本倒退/);
  assert.equal(advanceSession(b,changed,'V02'),b);
  assert.ok(chooseView(b));
});
test('automatic and prescribed handover observations agree and can repeat the best viewpoint across revisions',()=>{
  const automatic=runEpisode(before,event,query,'joint',6,cfg.seed);
  const replay=runEpisode(before,event,query,'joint',6,cfg.seed,automatic.run.used);
  assert.equal(automatic.outcome,'no-match');assert.equal(replay.outcome,automatic.outcome);
  assert.deepEqual(replay.run.used,automatic.run.used);
  assert.deepEqual(replay.run.steps.map(s=>s.observations),automatic.run.steps.map(s=>s.observations));
  assert.deepEqual(replay.run.revisionNotices,automatic.run.revisionNotices);
  const currentEvidence=new Set(replay.run.steps.filter(s=>s.sceneVersion===2).flatMap(s=>s.observedIds));
  assert.ok(conclude(replay.run).fresh.every(id=>currentEvidence.has(id)));
  const stable=runEpisode(before,before,query,'joint',6,cfg.seed);
  assert.equal(stable.outcome,'verified');assert.deepEqual(stable.run.revisionNotices,[]);
  assert.equal(stable.answer,'p1');
});
