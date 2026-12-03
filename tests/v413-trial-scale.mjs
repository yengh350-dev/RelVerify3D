import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpus, platform, release, arch } from 'node:os';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { shiftTrialLedger, shiftTrialSummary } from '../server/shift-trial-review.mjs';

const seed = 0x503413;
const asOf = '2026-11-30T12:00:00.000Z';
const epoch = Date.parse(asOf), hour = 3600000, day = 24 * hour;
let state = seed;
function random(upper) {
  state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
  return (state >>> 0) % upper;
}
const utc = ms => new Date(ms).toISOString();
const fixture = [];
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE shift_trials(id TEXT PRIMARY KEY,projectId TEXT NOT NULL,pilotId TEXT NOT NULL,
  shiftRef TEXT NOT NULL COLLATE NOCASE,createdAt TEXT NOT NULL,status TEXT NOT NULL,record TEXT NOT NULL CHECK(json_valid(record)),
  UNIQUE(projectId,shiftRef));
  CREATE INDEX shift_trial_recent ON shift_trials(projectId,createdAt,id);
  CREATE INDEX shift_trial_pilot ON shift_trials(projectId,pilotId,createdAt,id);`);
const add = db.prepare('INSERT INTO shift_trials VALUES(?,?,?,?,?,?,?)');
const inputHash = createHash('sha256');

function syntheticRecord(i) {
  const plant = i % 10 < 7 ? 1 : 2 + (i % 2);
  const lane = random(4), projectId = 'demo-' + plant, pilotId = projectId + '-pilot-' + lane;
  const basis = random(2) ? 'nominal' : 'conservative', target = 360 + lane * 40;
  const model = target + (basis === 'nominal' ? 36 : -22);
  const baseline = random(5) ? Math.max(0,target + random(141) - 70) : model;
  const open = random(9) === 0;
  const start = open && random(2) ? epoch + random(10) * hour : epoch - (1 + random(180)) * day;
  const end = start + 8 * hour;
  const created = Math.min(start - hour, epoch - hour);
  const supply = random(6) === 0 ? random(target) : target + random(260);
  const done = i % 61 === 0 ? 0 : Math.min(random(6) ? Math.max(0,target + random(181) - 90) : supply,supply);
  const conditions = random(7) === 0 ? 'changed' : 'matched';
  return {
    schema:'relverify3d.shift-trial.v1', id:'t-'+('000000'+i).slice(-6), projectId, pilotId,
    pilotName:'合成试点 '+lane, runId:'run-'+pilotId, shiftRef:'S-'+i, plannedStart:utc(start),
    plannedEnd:utc(end), createdAt:utc(created), status:open?'frozen':'closed', basis,
    targetUnits:target, shiftMinutes:480, predictedUnits:model, baselineUnits:baseline,
    baselineSource:'QA 排产表，模拟数据', actual:open?null:{actualUnits:done,availableUnits:supply,conditions,
      deviationNote:conditions==='changed'?'替换工位, "QA"':'',sourceNote:'台账, "QA"\n仅供复算',recordedAt:utc(end+hour)},
    comparison:open?null:{modelErrorUnits:model-done,baselineErrorUnits:baseline-done,
      modelAbsErrorUnits:Math.abs(model-done), baselineAbsErrorUnits:Math.abs(baseline-done),
      modelFalsePass:model>=target&&done<target, baselineFalsePass:baseline>=target&&done<target,
      actualMetTarget:done>=target, demandLimited:supply===done||supply<target},
  };
}

// Derive every statistic from the raw plan, load and actual quantities, independently
// of stored comparison flags and of the production SQL aggregation.
function reference(rows) {
  const closed=rows.filter(r=>r.actual!==null), open=rows.filter(r=>r.actual===null);
  const same=closed.filter(r=>r.actual.conditions==='matched');
  const comparable=same.filter(r=>r.actual.availableUnits>=r.targetUnits && r.actual.actualUnits<r.actual.availableUnits);
  const error=(r,key)=>r[key]-r.actual.actualUnits;
  const falsePass=(r,key)=>r[key]>=r.targetUnits && r.actual.actualUnits<r.targetUnits;
  const better=(r,k)=>Math.abs(error(r,k));
  function metrics(key) {
    const diff=comparable.map(r=>error(r,key));
    return {
      mae:diff.length ? diff.reduce((a,b)=>a+Math.abs(b),0)/diff.length : null,
      bias:diff.length ? diff.reduce((a,b)=>a+b,0)/diff.length : null,
      falsePass:comparable.filter(r=>falsePass(r,key)).length,
      falsePassDenominator:comparable.filter(r=>r[key]>=r.targetUnits).length,
    };
  }
  return {
    asOf,total:rows.length,open:open.length,overdue:open.filter(r=>Date.parse(r.plannedEnd)<=epoch).length,
    comparable:comparable.length,changed:closed.length-same.length,demandLimited:same.length-comparable.length,
    model:metrics('predictedUnits'),baseline:metrics('baselineUnits'),
    modelBetter:comparable.filter(r=>better(r,'predictedUnits')<better(r,'baselineUnits')).length,
    ties:comparable.filter(r=>better(r,'predictedUnits')===better(r,'baselineUnits')).length,
    baselineBetter:comparable.filter(r=>better(r,'predictedUnits')>better(r,'baselineUnits')).length,
    allRecorded:{count:closed.length,modelFalsePass:closed.filter(r=>falsePass(r,'predictedUnits')).length,
      baselineFalsePass:closed.filter(r=>falsePass(r,'baselineUnits')).length},
  };
}

// Read one logical CSV record (embedded newlines and doubled quotes can occur).
function readCells(record) {
  assert.ok(record.endsWith('\r\n'));
  const cells=[];
  let cell='', quoted=false;
  for(let i=0;i<record.length-2;i++) {
    const char=record[i];
    if (char==='"') {
      if(quoted && record[i+1]==='"') {cell+='"';i++;}
      else quoted=!quoted;
    } else if(char===',' && !quoted) {cells.push(cell);cell='';}
    else cell+=char;
  }
  assert.equal(quoted,false);
  return [...cells,cell];
}
function checkExport(projectId,pilotId,rows) {
  const byId = new Map(rows.map(r=>[r.id,r]));
  const expected=rows.toSorted((a,b)=>a.createdAt!==b.createdAt ? (a.createdAt>b.createdAt?-1:1) : (a.id>b.id?-1:1));
  const hash=createHash('sha256');
  let bytes=0, line=0, header;
  for(const part of shiftTrialLedger(db,projectId,pilotId,asOf)) {
    bytes+=Buffer.byteLength(part);hash.update(part);
    const cells=readCells(part);
    if(!header) {header=cells;continue;}
    assert.equal(cells.length,header.length);
    const row=byId.get(cells[header.indexOf('验收ID')]);
    assert.ok(row);
    assert.equal(row.id,expected[line].id);
    assert.equal(cells[0],row.projectId);
    assert.equal(cells[header.indexOf('归档ID')],row.pilotId);
    assert.equal(cells[header.indexOf('实际交付件数')],row.actual?String(row.actual.actualUnits):'');
    assert.equal(cells[header.indexOf('实绩来源')],row.actual?.sourceNote??'');
    byId.delete(row.id);line++;
  }
  assert.equal(line,rows.length);assert.equal(byId.size,0);
  const first=hash.digest('hex');
  const second=createHash('sha256');
  for(const part of shiftTrialLedger(db,projectId,pilotId,asOf)) second.update(part);
  assert.equal(first,second.digest('hex'));
  return {dataRows:line,utf8Bytes:bytes,sha256:first,identicalOnSecondExport:true};
}

const warmup=4,repeats=17;
// Test-side reference for the previous SQLite plan. The data, index, aggregate
// expressions, filters and connection remain identical in both branches.
const previousPlanner = {
  prepare(sql) {
    const previous = sql.replaceAll(' AS MATERIALIZED (',' AS (');
    assert.notEqual(previous,sql,'Benchmark baseline must differ by the materialization hint');
    return db.prepare(previous);
  },
};
function sampleStats(samples) {
  const sorted=samples.toSorted((a,b)=>a-b);
  const round=value=>Number(value.toFixed(3));
  return {median:round(sorted[Math.floor(samples.length/2)]),
    p95:round(sorted[Math.ceil(.95*samples.length)-1]),samples:samples.map(round)};
}

function evaluate(projectId,pilotId) {
  const rows=fixture.filter(r=>r.projectId===projectId && (!pilotId || r.pilotId===pilotId));
  const expected=reference(rows);
  const candidates=[db,previousPlanner], timings=[[],[]];
  for(let i=0;i<warmup;i++) {
    for(const candidate of candidates) assert.deepEqual(shiftTrialSummary(candidate,projectId,pilotId,asOf),expected);
  }
  // Alternate first runner on successive paired observations.
  for(let i=0;i<repeats;i++) {
    for(const key of (i%2 ? [0,1] : [1,0])) {
      const start=performance.now();
      const result=shiftTrialSummary(candidates[key],projectId,pilotId,asOf);
      timings[key].push(performance.now()-start);
      assert.deepEqual(result,expected);
    }
  }
  const [queryMs,baselineQueryMs]=timings.map(sampleStats);
  return {projectId,pilotId,summary:expected,allMetricsMatched:true,oldAndNewSQLMatchIndependentTotals:true,
    queryMs,baselineQueryMs,medianSpeedup:Number((baselineQueryMs.median/queryMs.median).toFixed(3)),
    summarySHA256:createHash('sha256').update(JSON.stringify(expected)).digest('hex'),csv:checkExport(projectId,pilotId,rows)};
}
try {
  db.exec('BEGIN');
  for(let i=0;i<20000;i++) {
    const r=syntheticRecord(i), record=JSON.stringify(r);
    add.run(r.id,r.projectId,r.pilotId,r.shiftRef,r.createdAt,r.status,record);
    fixture.push(r);
    inputHash.update(record+'\n');
  }
  db.exec('COMMIT');
  const scopes=[evaluate('demo-1',null),evaluate('demo-1','demo-1-pilot-2'),evaluate('demo-2',null),evaluate('demo-3','demo-3-pilot-0')];
  console.log(JSON.stringify({
    schema:'relverify3d.trial-scale.v1',protocol:'Synthetic fixed-seed ledger. Warm in-memory SQLite summary only; excludes HTTP, production storage, concurrent users and exports. Durations are descriptive observations on this machine.',
    seed,asOf,generatedRows:fixture.length,projectCount:3,inputSHA256:inputHash.digest('hex'),warmupQueriesPerScope:warmup,measuredQueriesPerScopePerVariant:repeats,
    comparison:'Alternating paired runs. Baseline uses the same SQL without AS MATERIALIZED. Both variants checked against the independent oracle on every run.',
    machine:{system:platform(),release:release(),arch:arch(),cpu:cpus()[0]?.model,logicalCores:cpus().length,node:process.version,
      sqlite:db.prepare('SELECT sqlite_version() version').get().version},scopes,
  },null,2));
} finally {db.close();}
