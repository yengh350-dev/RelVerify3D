import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {performance} from 'node:perf_hooks';
import {cpus,platform} from 'node:os';
import {installShiftReviewIndexes} from '../server/shift-review-indexes.mjs';
import {shiftTrialReviewPage,shiftTrialReviewLedger} from '../server/shift-trial-review.mjs';

const asOf='2026-12-01T00:00:00.000Z', epoch=Date.parse(asOf);
const seed=4151201;
let state=seed;
function draw(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state/4294967296*n);}
const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE shift_trials(id TEXT PRIMARY KEY,projectId TEXT,pilotId TEXT,status TEXT,createdAt TEXT,record TEXT);
CREATE INDEX shift_trial_recent ON shift_trials(projectId,createdAt,id);
CREATE INDEX shift_trial_pilot ON shift_trials(projectId,pilotId,createdAt,id)`);
const add=db.prepare('INSERT INTO shift_trials VALUES(?,?,?,?,?,?)'), rows=[];
db.exec('BEGIN');
for(let i=0;i<12000;i++){
  const projectId=i%4?'A':'B', pilotId=projectId+'-'+draw(4), targetUnits=550+draw(200), id='T'+String(i).padStart(5,'0');
  const predictedUnits=targetUnits+draw(21)-9,baselineUnits=targetUnits+draw(23)-12;
  const open=draw(8)===0, availableUnits=targetUnits+draw(180)-40, done=Math.min(availableUnits,targetUnits+draw(200)-85);
  const actual=open?null:{actualUnits:done,availableUnits,conditions:draw(6)?'matched':'changed',sourceNote:'WMS-'+i};
  const record={id,projectId,pilotId,shiftRef:id,pilotName:pilotId,targetUnits,predictedUnits,baselineUnits,
    plannedEnd:new Date(epoch+(open?draw(7)-3:-draw(30))*3600000).toISOString(),
    createdAt:new Date(epoch-(100+draw(100))*3600000).toISOString(),status:open?'frozen':'closed',actual,basis:'nominal',
    comparison:open?null:{demandLimited:done===availableUnits||availableUnits<targetUnits,modelErrorUnits:predictedUnits-done,baselineErrorUnits:baselineUnits-done}};
  if (i%4===0) record.actualVersion=open?0:1+draw(4);
  add.run(id,projectId,pilotId,record.status,record.createdAt,JSON.stringify(record));rows.push(record);
}
db.exec('COMMIT');
const groups=['all','comparable','modelFalsePass','baselineFalsePass','modelDeliveryMiss','baselineDeliveryMiss','overdue','changed','demandLimited'];
const priority=new Set(groups.slice(2,6));
function matches(r,group) {
  if (group==='all') return true;
  const a=r.actual;
  if (!a) return group==='overdue' && r.plannedEnd<=asOf;
  const limited=a.actualUnits===a.availableUnits || a.availableUnits<r.targetUnits;
  const changed=a.conditions==='changed', comparable=!changed && !limited;
  const model=r.predictedUnits>=r.targetUnits && a.actualUnits<r.targetUnits, base=r.baselineUnits>=r.targetUnits && a.actualUnits<r.targetUnits;
  return {changed, comparable, demandLimited:!changed&&limited,modelFalsePass:comparable&&model,
    baselineFalsePass:comparable&&base,modelDeliveryMiss:model,baselineDeliveryMiss:base}[group]??false;
}
const gap=r=>r.targetUnits-r.actual.actualUnits;
function compare(a,b,group){
  const byPriority=priority.has(group)?gap(b)-gap(a):group==='overdue'?a.plannedEnd.localeCompare(b.plannedEnd):0;
  return byPriority||b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id);
}
const scopeRows=rows.filter(r=>r.projectId==='A'), sampleScopes=[['A',null],['A','A-1'],['B',null],['B','absent']];
function timings(){
  const out={};
  for(const group of [...priority,'overdue']){
    const times=[];
    for(let i=0;i<10;i++){
      const start=performance.now();
      shiftTrialReviewPage(db,'A',null,asOf,group,1);
      if(i>=3) times.push(performance.now()-start);
    }
    out[group]=+times.sort((a,b)=>a-b)[3].toFixed(3);
  }
  return out;
}
try{
  const before=timings();
  installShiftReviewIndexes(db);
  const after=timings(),checks=[];
  for(const [project,pilot] of sampleScopes)for(const group of groups){
    const expected=rows.filter(r=>r.projectId===project&&(!pilot||r.pilotId===pilot)&&matches(r,group)).sort((a,b)=>compare(a,b,group));
    const pages=Math.ceil(expected.length/12);
    for(const p of new Set([1,Math.max(1,Math.ceil(pages/2)),Math.max(1,pages),pages+1])){
      const result=shiftTrialReviewPage(db,project,pilot,asOf,group,p);
      assert.equal(result.meta.total,expected.length);
      assert.deepEqual(result.data.map(r=>r.id),expected.slice((p-1)*12,p*12).map(r=>r.id));
    }
    let i=-1,columns;
    // The generator yields one logical row at a time. Fixture string fields have no commas or quotes.
    for(const row of shiftTrialReviewLedger(db,project,pilot,asOf,group)){
      const cells=row.trimEnd().replace(/^\uFEFF/,'').split(',').map(s=>s.replace(/^"|"$/g,''));
      if(i===-1){columns=cells;i++;continue;}
      const r=expected[i++];
      assert.equal(cells[columns.indexOf('验收ID')],r.id);
      assert.equal(cells[columns.indexOf('复核时点 UTC')],asOf);
      assert.equal(cells[columns.indexOf('当前实绩版本')],String(r.actualVersion??(r.actual?1:0)));
      assert.equal(cells[columns.indexOf('目标缺口件')],r.actual?String(Math.max(0,gap(r))):'');
    }
    assert.equal(i,expected.length);checks.push({project,pilot,group,matched:i});
  }
  console.log(JSON.stringify({synthetic:true,seed,rows:rows.length,measuredProjectRows:scopeRows.length,asOf,
    platform:platform(),cpu:cpus()[0].model,node:process.version,sqlite:db.prepare('SELECT sqlite_version() v').get().v,
    protocol:'In-memory SQLite, same database before/after exception indexes; 3 warmups then median of 7 first-page queries (count + 12 rows). All filtered CSV IDs and versions and boundary/middle pages compared with an independent JS reference.',
    beforeMs:before,afterMs:after,scopesChecked:checks.length,checks},null,2));
}finally{db.close();}
