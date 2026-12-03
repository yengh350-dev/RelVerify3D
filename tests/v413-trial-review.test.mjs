import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { shiftTrialSummary, shiftTrialLedger } from '../server/shift-trial-review.mjs';

const asOf='2026-11-30T12:00:00.000Z';
function ledger(rows) {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE shift_trials(id TEXT,projectId TEXT,pilotId TEXT,createdAt TEXT,status TEXT,record TEXT)');
  const add=db.prepare('INSERT INTO shift_trials VALUES(?,?,?,?,?,?)');
  for(const [i,input] of rows.entries()) {
    const t={id:String(i),projectId:'P',pilotId:'A',shiftRef:'班-'+i,pilotName:'测试',createdAt:asOf,
      plannedEnd:asOf,status:'closed',basis:'nominal',predictedUnits:680,baselineUnits:640,targetUnits:680,...input};
    add.run(t.id,t.projectId,t.pilotId,t.createdAt,t.status,JSON.stringify(t));
  }
  return db;
}
const actual=(units,limited=false,conditions='matched')=>({
  actual:{actualUnits:units,availableUnits:limited?units:900,conditions,sourceNote:'线 A, "整班"',recordedAt:asOf},
  comparison:{demandLimited:limited,modelErrorUnits:680-units,baselineErrorUnits:640-units}
});
test('matched pairs, depleted demand and changed conditions reconcile to an unfiltered ledger',()=>{
  const db=ledger([actual(600),actual(680),actual(300,true),actual(0,false,'changed'),{status:'frozen'},
    {status:'frozen',plannedEnd:'2026-12-01T12:00:00.000Z'},{pilotId:'B',...actual(660)},{projectId:'Q',...actual(999)}]);
  try {
    const s=shiftTrialSummary(db,'P','A',asOf);
    assert.deepEqual(s.model,{mae:40,bias:40,falsePass:1,falsePassDenominator:2});
    assert.deepEqual(s.baseline,{mae:40,bias:0,falsePass:0,falsePassDenominator:0});
    assert.deepEqual(s.allRecorded,{count:4,modelFalsePass:3,baselineFalsePass:0});
    assert.deepEqual([s.total,s.open,s.overdue,s.comparable,s.changed,s.demandLimited,s.modelBetter,s.ties,s.baselineBetter],[6,2,1,2,1,1,1,0,1]);
    const all=shiftTrialSummary(db,'P',null,asOf);
    assert.equal(all.ties,1);assert.equal(all.total,7);
    const empty=shiftTrialSummary(db,'Q','absent',asOf);
    assert.equal(empty.model.mae,null);assert.equal(empty.baseline.bias,null);assert.equal(empty.open,0);
  } finally {db.close();}
});
test('UTF-8 CSV retains zeroes and source evidence and quotes spreadsheet-sensitive text',()=>{
  const db=ledger([{...actual(0),baselineSource:'  =输入',shiftRef:'现场, "晚班"'},{projectId:'Q',shiftRef:'不可导出',...actual(2)}]);
  try {
    const csv=[...shiftTrialLedger(db,'P',null,asOf)].join('');
    assert.equal(csv.charCodeAt(0),0xfeff);
    assert.ok(csv.includes('"现场, ""晚班"""'));assert.ok(csv.includes('"线 A, ""整班"""'));
    assert.ok(csv.includes('"\'  =输入"'));assert.ok(csv.includes(',900,0,'));
    assert.ok(!csv.includes('不可导出'));assert.equal(csv.split('\r\n').length,3);
  } finally {db.close();}
});
