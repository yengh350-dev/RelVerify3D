import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { shiftTrialReviewPage, shiftTrialReviewLedger, shiftTrialSummary } from '../server/shift-trial-review.mjs';

const asOf='2026-12-01T09:00:00.000Z';
const dayBefore='2026-11-30T09:00:00.000Z';
function ledger(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE shift_trials(id TEXT PRIMARY KEY,projectId TEXT,pilotId TEXT,createdAt TEXT,status TEXT,record TEXT)');
  const add=db.prepare('INSERT INTO shift_trials VALUES(?,?,?,?,?,?)');
  const put = (id, options={}) => {
    const {qty=80,supply=110,conditions='matched',open=false,plannedEnd=asOf,...fields}=options;
    const trial={id,shiftRef:id,projectId:'P',pilotId:'A',createdAt:asOf,plannedEnd,
      predictedUnits:100,baselineUnits:100,targetUnits:100,status:open?'frozen':'closed',...fields};
    trial.actual=open?null:{actualUnits:qty,availableUnits:supply,conditions,sourceNote:'QA'};
    trial.comparison=open?null:{demandLimited:supply===qty||supply<trial.targetUnits,
      modelErrorUnits:trial.predictedUnits-qty,baselineErrorUnits:trial.baselineUnits-qty};
    add.run(id,trial.projectId,trial.pilotId,trial.createdAt,trial.status,JSON.stringify(trial));
    return trial;
  };
  return {db,put};
}

test('review cohorts reconcile to the current summary including workload censoring, equality and missing observations',t=>{
  const {db,put}=ledger(t);
  put('target-boundary',{qty:100});
  put('both-miss',{qty:80});
  put('model-miss',{qty:0,baselineUnits:90,actualVersion:4});
  put('baseline-miss',{qty:45,predictedUnits:90});
  put('low-supply',{qty:70,supply:80});
  put('fully-delivered',{qty:100,supply:100});
  put('change-and-empty',{qty:0,supply:0,conditions:'changed'});
  put('due-earlier',{open:true,plannedEnd:dayBefore}); put('due-now',{open:true});
  put('future',{open:true,plannedEnd:'2026-12-01T09:00:00.001Z'});
  put('other-pilot',{pilotId:'B'});put('other-project',{projectId:'Q',pilotId:'B'});
  const summary=shiftTrialSummary(db,'P','A',asOf);
  const expected={
    comparable:[summary.comparable,['target-boundary','model-miss','both-miss','baseline-miss']],
    modelFalsePass:[summary.model.falsePass,['model-miss','both-miss']],
    baselineFalsePass:[summary.baseline.falsePass,['baseline-miss','both-miss']],
    modelDeliveryMiss:[summary.allRecorded.modelFalsePass,['model-miss','change-and-empty','low-supply','both-miss']],
    baselineDeliveryMiss:[summary.allRecorded.baselineFalsePass,['change-and-empty','baseline-miss','low-supply','both-miss']],
    overdue:[summary.overdue,['due-earlier','due-now']],
    changed:[summary.changed,['change-and-empty']],
    demandLimited:[summary.demandLimited,['low-supply','fully-delivered']],
  };
  for (const [cohort,[count,ids]] of Object.entries(expected)) {
    const page=shiftTrialReviewPage(db,'P','A',asOf,cohort);
    assert.equal(page.meta.total,count,cohort);assert.equal(page.meta.asOf,asOf);
    assert.deepEqual(page.data.map(r=>r.id),ids,cohort);
    const [header,...lines]=shiftTrialReviewLedger(db,'P','A',asOf,cohort);
    assert.ok(header.startsWith('\uFEFF项目ID')); assert.equal(lines.length,count);
    lines.forEach((line,i)=>assert.ok(line.startsWith('"P","'+ids[i]+'",'),cohort+' '+ids[i]));
  }
  assert.equal(shiftTrialReviewPage(db,'P','A',asOf,'all').meta.total,summary.total);
  assert.equal(shiftTrialReviewPage(db,'P',null,asOf).meta.total,11);
  assert.equal(shiftTrialReviewPage(db,'Q','A',asOf).meta.total,0);
  const model=shiftTrialReviewPage(db,'P','A',asOf,'modelFalsePass').data;
  assert.deepEqual(model.map(r=>r.actualVersion),[4,1]);
  const due=shiftTrialReviewPage(db,'P','A',asOf,'overdue').data;
  assert.deepEqual(due.map(r=>r.actualVersion),[0,0]);
  assert.ok([...shiftTrialReviewLedger(db,'P','A',asOf,'overdue')][1].endsWith(',"'+asOf+'",\r\n'));
  assert.ok([...shiftTrialReviewLedger(db,'P','A',asOf,'modelFalsePass')][1].endsWith(',"'+asOf+'",100\r\n'));
});

test('page boundaries and export share shortage ranking with stable ties, across pilot and project scopes',t=>{
  const {db,put}=ledger(t);
  for(let i=0;i<27;i++) put('A'+String(i).padStart(2,'0'),{qty:i%3,createdAt:i%2 ? asOf : dayBefore});
  put('B01',{pilotId:'B',qty:1});
  const all=Array.from({length:27},(_,i)=>i).sort((a,b)=>a%3-b%3 || b%2-a%2 || b-a)
    .map(i=>'A'+String(i).padStart(2,'0'));
  const pages=[1,2,3,4].map(n=>shiftTrialReviewPage(db,'P','A',asOf,'modelFalsePass',n));
  assert.deepEqual(pages.map(p=>p.data.length),[12,12,3,0]);
  assert.deepEqual(pages.flatMap(p=>p.data.map(t=>t.id)),all);
  const lines=[...shiftTrialReviewLedger(db,'P','A',asOf,'modelFalsePass')].slice(1);
  assert.equal(lines.length,27);
  lines.forEach((line,i)=>assert.ok(line.startsWith('"P","'+all[i]+'",')));
  assert.equal(shiftTrialReviewPage(db,'P','A',asOf,'modelFalsePass',999).meta.total,27);
  assert.deepEqual(shiftTrialReviewPage(db,'P','missing',asOf,'all').meta,
    {cohort:'all',asOf,page:1,limit:12,total:0,pages:0});
  assert.equal([...shiftTrialReviewLedger(db,'Q',null,asOf,'comparable')].length,1);
  assert.throws(()=>shiftTrialReviewPage(db,'P','A',asOf,'__proto__'),RangeError);
});
