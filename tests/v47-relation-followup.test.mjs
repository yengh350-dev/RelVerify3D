import test from 'node:test';
import assert from 'node:assert/strict';
import { RELATION_TASKS } from '../dist/relation-catalog.js';
import { createScene,createSession,parseQuery,mutateScenario,conclude,advanceSession,runEpisode,VIEWS,sense } from '../dist/engine.js';
import { suggestEvidenceViews } from '../dist/relation-followup.js';

function fieldFixture() {
  const cfg=RELATION_TASKS.find(t=>t.id==='rel-pumpbay-blind').config;
  const memory=createScene(cfg.scene), q=parseQuery(cfg.query);
  const world=mutateScenario(memory,cfg.change,cfg.seed,q);
  return {cfg,memory,q,world,session:createSession(memory,q,'joint',2,cfg.seed)};
}
test('supplementary recommendations use belief geometry and do not convert a predicted object into an observation',()=>{
  const {memory,world,session}=fieldFixture(), start=conclude(session);
  const tips=suggestEvidenceViews(session,start);assert.equal(tips.length,VIEWS.length);
  const predicted=tips.find(t=>t.expected.some(o=>o.id==='instrument'));
  assert.ok(predicted);
  const actual=sense(world,predicted.view,1).map(o=>o.id);
  assert.equal(actual.includes('instrument'),false);
  const updated=advanceSession(session,world,predicted.view.id),verdict=conclude(updated);
  assert.ok(verdict.unseen.includes('instrument'));assert.equal(verdict.status,'inconclusive');
  assert.equal(suggestEvidenceViews(updated,verdict).some(t=>t.view.id===predicted.view.id),false);
  assert.equal(memory.objects.find(o=>o.id==='instrument').present,true);
});
test('specified sequence preserves partial and exhausted observations, including the pending object',()=>{
  const {cfg,memory,q,world,session}=fieldFixture();
  const used=['V08','V02'];let manual=session;
  for(const id of used)manual=advanceSession(manual,world,id);
  for(const n of [1,2]){
    const record=runEpisode(memory,world,q,'joint',2,cfg.seed,used.slice(0,n));
    assert.deepEqual(record.run.used,used.slice(0,n));assert.equal(record.steps,n);
    assert.deepEqual(record.run.steps,manual.steps.slice(0,n));
    assert.equal(record.outcome,'inconclusive');assert.equal(record.answered,false);
    assert.ok(conclude(record.run).unseen.includes('instrument'));
  }
  assert.deepEqual(used,['V08','V02']);
});
test('stored view sequences reject illegal, repeated, excess and post-verdict steps',()=>{
  const {cfg,memory,q,world}=fieldFixture();
  for(const invalid of [[],['V13'],['V01','V01'],['V01','V02','V03']])
    assert.throws(()=>runEpisode(memory,world,q,'joint',2,cfg.seed,invalid),RangeError);
  assert.throws(()=>runEpisode(memory,world,q,'stale',1,cfg.seed,['V01']),RangeError);
  const receiving=RELATION_TASKS.find(t=>t.id==='rel-receiving-buffer').config;
  const room=createScene(receiving.scene), query=parseQuery(receiving.query);
  const verified=runEpisode(room,room,query,'joint',receiving.budget,receiving.seed);
  assert.equal(verified.outcome,'verified');const used=verified.run.used;
  assert.throws(()=>runEpisode(room,room,query,'joint',12,receiving.seed,[...used,VIEWS.find(v=>!used.includes(v.id)).id]),RangeError);
});
