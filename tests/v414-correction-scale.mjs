// Reproduce with ./runtime/node tests/v414-correction-scale.mjs > reports/v4.14-correction-scale.json
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shiftCorrectionSummary, shiftCorrectionLedger, shiftTrialLedger } from '../server/shift-trial-review.mjs';

const seed = 0x414c0de;
const referenceTime = '2026-11-30T00:00:00.000Z';
let state = seed;
function random(n) {
  state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
  return (state >>> 0) % n;
}
const storage = mkdtempSync(join(tmpdir(), 'rv414-scale-'));
process.env.RV_STORAGE = storage;
const { db } = await import('../server/db.mjs');
const atMinute = m => new Date(Date.UTC(2024, 0, 1) + m * 60000).toISOString();
const fixture = [];
const projectPilots = new Map();
const inputHash = createHash('sha256');
const distribution = {frozen:0, closedUnmodified:0, oneToThreeChanges:0, fourToEightChanges:0, twentyToFiftyChanges:0,
  legacyUnversionedFrozen:0, legacyUnversionedClosed:0};

function evidence(row, units, revision, time) {
  const available = units + random(12);
  const matched = random(9) !== 0;
  const actual = {actualUnits:units,availableUnits:available,conditions:matched?'matched':'changed',
    sourceNote:'合成台账, 第"'+revision+'"版',deviationNote:matched?'':'临时停线',recordedAt:time,recordedBy:'operator-'+(revision%4)};
  const me=row.model-units, be=row.baseline-units, met=units>=row.target;
  return {actual,comparison:{actualMetTarget:met,modelErrorUnits:me,baselineErrorUnits:be,
    modelAbsErrorUnits:Math.abs(me),baselineAbsErrorUnits:Math.abs(be),modelFalsePass:row.model>=row.target&&!met,
    baselineFalsePass:row.baseline>=row.target&&!met,demandLimited:available===units||available<row.target}};
}
function generate() {
  const project = db.prepare('INSERT INTO projects(id,owner,name,domain,createdAt,updatedAt) VALUES(?,?,?,?,?,?)');
  const pilot = db.prepare('INSERT INTO field_pilots(id,projectId,runId,name,actor,requestKey,fingerprint,createdAt,report) VALUES(?,?,?,?,?,?,?,?,?)');
  const trial = db.prepare('INSERT INTO shift_trials(id,projectId,pilotId,shiftRef,createdAt,status,record) VALUES(?,?,?,?,?,?,?)');
  const correction = db.prepare('INSERT INTO shift_trial_corrections(id,projectId,trialId,version,createdAt,record) VALUES(?,?,?,?,?,?)');
  for (let p=0; p<5; p++) {
    const projectId='factory-'+p;
    project.run(projectId,'sim',projectId,'warehouse',atMinute(0),atMinute(0));
    projectPilots.set(projectId,[]);
    // The fifth project is empty. In each other project the sixth pilot is empty.
    for (let a=0; a<(p===4?0:6); a++) {
      const pilotId=projectId+'-pilot-'+a;
      projectPilots.get(projectId).push(pilotId);
      pilot.run(pilotId,projectId,'run-'+pilotId,pilotId,'sim',pilotId,'synthetic',atMinute(0),'{}');
      for (let i=0; i<(a===5?0:240); i++) {
        const id=pilotId+'-shift-'+i, minute=(p*1440+a*240+i)*16;
        const target=10+random(700), kind=random(100);
        const row={id,projectId,pilotId,target,model:target+random(11)-5,baseline:target+random(11)-5,units:[]};
        let versions;
        if (kind<12) { versions=0; distribution.frozen++; }
        else if (kind<40) { versions=1; distribution.closedUnmodified++; }
        else if (kind<94) { versions=2+random(3); distribution.oneToThreeChanges++; }
        else if (kind<98) { versions=5+random(5); distribution.fourToEightChanges++; }
        else { versions=21+random(31); distribution.twentyToFiftyChanges++; }
        // The oracle keeps only original inputs. It never reads stored comparison flags or query output.
        for (let v=1; v<=versions; v++) row.units.push(target+random(11)-5);
        fixture.push(row);
        inputHash.update(JSON.stringify(row)+'\n');
        const snapshots=row.units.map((units,r) => evidence(row,units,r+1,atMinute(minute+481+r)));
        const current=snapshots.at(-1);
        const record={schema:'relverify3d.shift-trial.v1',id,projectId,pilotId,pilotName:pilotId,runId:'run-'+pilotId,
          shiftRef:'S-'+a+'-'+i,createdAt:atMinute(minute),plannedStart:atMinute(minute+1),plannedEnd:atMinute(minute+481),
          basis:'nominal',baselineSource:'合成排班表',predictedUnits:row.model,baselineUnits:row.baseline,targetUnits:target,
          status:versions?'closed':'frozen',actual:current?.actual??null,comparison:current?.comparison??null};
        if (versions>1 || random(2)) record.actualVersion=versions;
        else distribution[versions?'legacyUnversionedClosed':'legacyUnversionedFrozen']++;
        trial.run(id,projectId,pilotId,record.shiftRef,record.createdAt,record.status,JSON.stringify(record));
        for (let j=1; j<snapshots.length; j++) {
          const before=snapshots[j-1],after=snapshots[j],version=j+1;
          const entry={id:id+'-v'+version,projectId,trialId:id,version,previousVersion:j,reason:'合成复核, '+version,
            recordedAt:after.actual.recordedAt,recordedBy:after.actual.recordedBy,before,after};
          correction.run(entry.id,projectId,id,version,entry.recordedAt,JSON.stringify(entry));
        }
      }
    }
  }
}

function cells(line) {
  assert.ok(line.endsWith('\r\n'));
  const out=[];
  let value='', quoted=false;
  for(let i=0;i<line.length-2;i++) {
    const ch=line[i];
    if (ch==='"' && quoted && line[i+1]==='"') { value+='"'; i++; }
    else if (ch==='"') quoted=!quoted;
    else if (ch===',' && !quoted) { out.push(value); value=''; }
    else value+=ch;
  }
  assert.equal(quoted,false);
  return [...out,value];
}
function verify(projectId,pilotId) {
  const selected=fixture.filter(r=>r.projectId===projectId && (!pilotId || r.pilotId===pilotId));
  const byId=new Map(selected.map(r=>[r.id,r]));
  const expected={entries:0,revisedTrials:0,upgraded:0,downgraded:0};
  for (const r of selected) {
    if (r.units.length<2) continue;
    expected.entries+=r.units.length-1;
    expected.revisedTrials++;
    const first=r.units[0]>=r.target, final=r.units.at(-1)>=r.target;
    if (!first && final) expected.upgraded++;
    if (first && !final) expected.downgraded++;
  }
  assert.deepEqual(shiftCorrectionSummary(db,projectId,pilotId),expected);
  function checkCsv(stream,withChanges) {
    const seen=new Set(), hash=createHash('sha256');
    let header;
    for (const line of stream) {
      hash.update(line);
      const row=cells(line);
      if (!header) { header=row.map(k=>k.replace(/^\uFEFF/,''));continue; }
      assert.equal(row.length,header.length);
      const col=k=>row[header.indexOf(k)];
      const r=byId.get(col('验收ID'));
      assert.ok(r);
      assert.equal(col('项目ID'),projectId);
      assert.equal(col('归档ID'),r.pilotId);
      const key=col(withChanges?'更正ID':'验收ID');
      assert.ok(!seen.has(key));
      seen.add(key);
      if (withChanges) {
        const v=Number(col('后版本'));
        assert.ok(Number.isSafeInteger(v) && v>=2 && v<=r.units.length);
        assert.equal(key,r.id+'-v'+v);
        assert.equal(col('前版本'),String(v-1));
        for (const [label,index] of [['更正前',v-2],['更正后',v-1]]) {
          assert.equal(col(label+'实际件数'),String(r.units[index]));
          assert.equal(col(label+'目标结果'),r.units[index]>=r.target?'达标':'未达标');
        }
      } else {
        assert.equal(col('当前实绩版本'),String(r.units.length));
        assert.equal(col('更正次数'),String(Math.max(0,r.units.length-1)));
        assert.equal(col('实际交付件数'),String(r.units.at(-1)??''));
      }
    }
    assert.ok(header);
    assert.equal(seen.size,withChanges?expected.entries:selected.length);
    return {dataRows:seen.size,sha256:hash.digest('hex')};
  }
  return {projectId,pilotId:pilotId??null,shifts:selected.length,...expected,
    effectiveLedger:checkCsv(shiftTrialLedger(db,projectId,pilotId,referenceTime),false),
    correctionLedger:checkCsv(shiftCorrectionLedger(db,projectId,pilotId),true)};
}

try {
  db.exec('BEGIN');
  generate();
  db.exec('COMMIT; ANALYZE');
  const indices=db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='shift_trial_corrections' ORDER BY name").all().map(r=>r.name);
  assert.ok(indices.includes('shift_correction_first'),'Production first-revision index is required for this protocol.');
  const scopes=[];
  for (const [projectId,pilots] of projectPilots) {
    scopes.push(verify(projectId));
    for (const pilotId of pilots) scopes.push(verify(projectId,pilotId));
  }
  // Known pilot from a different project must contribute zero rows.
  scopes.push(verify('factory-0','factory-1-pilot-0'));
  const totals=scopes.filter(s=>s.pilotId===null).reduce((out,s)=>{
    for (const key of Object.keys(out)) out[key]+=s[key];
    return out;
  },{shifts:0,entries:0,revisedTrials:0,upgraded:0,downgraded:0});
  assert.ok(totals.upgraded>0 && totals.downgraded>0);
  assert.ok(Object.values(distribution).every(n=>n>0));
  console.log(JSON.stringify({schema:'relverify3d.correction-scale.v1',synthetic:true,seed,
    protocol:'Fixed-seed synthetic QA on a temporary disk database initialized by the production SQLite schema. Raw per-shift quantity sequences are the independent oracle. Each scope checks summary counts and every current/trailing audit CSV row, version, quantity and target outcome. No field data or throughput measurement.',
    command:'./runtime/node tests/v414-correction-scale.mjs',node:process.version,sqlite:db.prepare('SELECT sqlite_version() v').get().v,
    indices,oracleInputSHA256:inputHash.digest('hex'),projects:projectPilots.size,pilots:[...projectPilots.values()].flat().length,
    scopesVerified:scopes.length,distribution,totals,scopes},null,2));
} finally {
  db.close();
  rmSync(storage,{recursive:true,force:true});
}
