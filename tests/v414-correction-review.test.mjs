import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { shiftTrialLedger, shiftTrialSummary, shiftCorrectionLedger, shiftCorrectionSummary } from '../server/shift-trial-review.mjs';

const time='2026-11-30T10:00:00.000Z';
function evidence(actualUnits,availableUnits=900) {
  return {
    actual:{actualUnits,availableUnits,sourceNote:'交接单A',conditions:'matched',deviationNote:'',recordedAt:time,recordedBy:'W1'},
    comparison:{actualMetTarget:actualUnits>=680,demandLimited:actualUnits===availableUnits,
      modelErrorUnits:680-actualUnits,baselineErrorUnits:640-actualUnits},
  };
}
test('manager roll-up counts revisions, distinct shifts and net reversals separately, within the selected scope',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE shift_trials(id TEXT PRIMARY KEY,projectId TEXT,pilotId TEXT,shiftRef TEXT,status TEXT,createdAt TEXT,record TEXT); CREATE TABLE shift_trial_corrections(trialId TEXT,projectId TEXT,version INTEGER,createdAt TEXT,record TEXT)');
    const addTrial=db.prepare('INSERT INTO shift_trials VALUES(?,?,?,?,?,?,?)');
    const addEntry=db.prepare('INSERT INTO shift_trial_corrections VALUES(?,?,?,?,?)');
    function shift(id,projectId,pilotId,snapshots) {
      const t={id, projectId,pilotId,shiftRef:id,plannedEnd:time,targetUnits:680,baselineUnits:640,predictedUnits:680, ...snapshots.at(-1)};
      if(snapshots.length>1) t.actualVersion=snapshots.length;
      addTrial.run(id,projectId,pilotId,id,'closed',time,JSON.stringify(t));
      for(let i=1;i<snapshots.length;i++){
        const entry={id:id+'-'+i,projectId,trialId:id,previousVersion:i,version:i+1,recordedAt:time,recordedBy:'W1',
          reason:'=补单,"A"',before:snapshots[i-1],after:snapshots[i]};
        addEntry.run(id,projectId,i+1,time,JSON.stringify(entry));
      }
    }
    shift('反转后恢复','P','A',[evidence(600),evidence(700),evidence(600)]);
    shift('补单转达标','P','A',[evidence(600),evidence(700),evidence(700,700)]);
    shift('扣除重复计数','P','B',[evidence(720),evidence(0)]);
    shift('未修订旧班次','P','A',[evidence(680)]);
    shift('其他客户','Q','A',[evidence(0),evidence(700)]);
    assert.deepEqual(shiftCorrectionSummary(db,'P'),{revisedTrials:3,entries:5,upgraded:1,downgraded:1});
    assert.deepEqual(shiftCorrectionSummary(db,'P','A'),{revisedTrials:2,entries:4,upgraded:1,downgraded:0});
    assert.deepEqual(shiftCorrectionSummary(db,'P','absent'),{revisedTrials:0,entries:0,upgraded:0,downgraded:0});
    const current=shiftTrialSummary(db,'P','A',time);
    assert.equal(current.total,3);assert.equal(current.comparable,2);assert.equal(current.demandLimited,1);
    assert.equal(current.model.falsePass,1);assert.equal(current.model.mae,40);
    const changes=[...shiftCorrectionLedger(db,'P','A')];
    assert.equal(changes.length,5);assert.equal(changes[0].charCodeAt(0),0xfeff);
    assert.ok(changes[0].includes('更正前实绩来源'));assert.ok(changes[0].includes('更正后目标结果'));
    assert.ok(changes.some(line=>line.includes('"供单受限","达标",-20,-60')));
    assert.ok(changes.some(line=>line.includes('"\'=补单,""A"""')));
    assert.ok(changes.every(line=>!line.includes('其他客户')&&!line.includes('扣除重复计数')));
    assert.equal([...shiftCorrectionLedger(db,'absent')].length,1);
    const latest=[...shiftTrialLedger(db,'P','A',time)];
    assert.equal(latest.length,4);
    assert.ok(latest.find(line=>line.includes('未修订旧班次')).endsWith(',1,0\r\n'));
    assert.ok(latest.find(line=>line.includes('补单转达标')).endsWith(',3,2\r\n'));
  } finally {db.close();}
});
