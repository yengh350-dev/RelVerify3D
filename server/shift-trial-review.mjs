import { resolveReviewAnchor } from './shift-review-anchor.mjs';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { resolve } from 'node:path';
import { z } from 'zod';

const filter = z.object({ pilotId: z.string().min(1).max(80).optional() }).strict();

// SQLite can use a partial expression index only when its physical predicates
// are visible at the scan. Build the same rules for those expressions and the
// numeric projection materialized once by the whole-project summary.
const paths = {
  ends:'plannedEnd', model:'predictedUnits', base:'baselineUnits', target:'targetUnits',
  actual:'actual.actualUnits', conditions:'actual.conditions', limited:'comparison.demandLimited',
};
const physicalFields = Object.fromEntries(Object.entries(paths).map(([name,path]) => [name,`json_extract(record,'$.${path}')`]));
const aliases = Object.fromEntries(Object.keys(paths).map(name => [name,name]));
const projectedFields = 'status, '+Object.entries(physicalFields).map(([name,expression]) => expression+' AS '+name).join(', ');

function groupsFor({model,base,target,actual,conditions,limited,ends}) {
  const comparable = `status='closed' AND ${conditions}='matched' AND ${limited}=0`;
  const modelMiss = `${model}>=${target} AND ${actual}<${target}`;
  const baselineMiss = `${base}>=${target} AND ${actual}<${target}`;
  const byGap = `${target}-${actual} DESC`;
  return {
    all: {where:'1', label:'所有班次'},
    comparable: {where:comparable, label:'同工况可比'},
    modelFalsePass: {where:`${comparable} AND ${modelMiss}`, label:'同工况可比 · 平台误判达标', priority:byGap},
    baselineFalsePass: {where:`${comparable} AND ${baselineMiss}`, label:'同工况可比 · 原方案误判达标', priority:byGap},
    modelDeliveryMiss: {where:`status='closed' AND ${modelMiss}`, label:'全部回填 · 平台预测达标但实际未达标', priority:byGap},
    baselineDeliveryMiss: {where:`status='closed' AND ${baselineMiss}`, label:'全部回填 · 原方案预测达标但实际未达标', priority:byGap},
    overdue: {where:`status='frozen' AND ${ends}<=?`, label:'到期待回填', priority:ends+' ASC'},
    changed: {where:`status='closed' AND ${conditions}='changed'`, label:'工况变化'},
    demandLimited: {where:`status='closed' AND ${conditions}='matched' AND ${limited}`, label:'同工况供单受限'},
  };
}
const reviewGroups = groupsFor(aliases);
const scanGroups = groupsFor(physicalFields);
const reviewFilter = filter.extend({
  cohort:z.enum(Object.keys(reviewGroups)).default('all'),
  snapshot:z.string().min(1).max(1200).optional(),
});
const reviewQuery = reviewFilter.extend({page:z.coerce.number().int().min(1).max(1e6).default(1)});

function scope(projectId, pilotId) {
  return {
    from: ' FROM shift_trials WHERE projectId=?' + (pilotId ? ' AND pilotId=?' : ''),
    params: pilotId ? [projectId, pilotId] : [projectId],
  };
}

// One snapshot and one indexed scan. Every registered shift is accounted for,
// including unreported shifts and those whose workload never tested capacity.
export function shiftTrialSummary(db, projectId, pilotId, asOf) {
  const { from, params } = scope(projectId, pilotId);
  // Materialize the small numeric projection once. Inlining would re-extract the
  // same JSON fields in every aggregate filter and absolute-error comparison.
  const row = db.prepare(`WITH ledger AS MATERIALIZED (
    SELECT ${projectedFields}
    ${from}
  ), classified AS (
    SELECT *, ${reviewGroups.comparable.where} AS comparable,
      model-actual AS me, base-actual AS be FROM ledger
  ) SELECT count(*) AS total, count(*) FILTER(WHERE status='frozen') AS open,
    count(*) FILTER(WHERE ${reviewGroups.overdue.where}) AS overdue,
    count(*) FILTER(WHERE ${reviewGroups.changed.where}) AS changed,
    count(*) FILTER(WHERE ${reviewGroups.demandLimited.where}) AS demandLimited,
    count(*) FILTER(WHERE comparable) AS comparable,
    avg(abs(me)) FILTER(WHERE comparable) AS modelMae, avg(me) FILTER(WHERE comparable) AS modelBias,
    avg(abs(be)) FILTER(WHERE comparable) AS baseMae, avg(be) FILTER(WHERE comparable) AS baseBias,
    count(*) FILTER(WHERE ${reviewGroups.modelFalsePass.where}) AS modelFalse,
    count(*) FILTER(WHERE comparable AND model>=target) AS modelDenom,
    count(*) FILTER(WHERE ${reviewGroups.baselineFalsePass.where}) AS baseFalse,
    count(*) FILTER(WHERE comparable AND base>=target) AS baseDenom,
    count(*) FILTER(WHERE comparable AND abs(me)<abs(be)) AS modelBetter,
    count(*) FILTER(WHERE comparable AND abs(me)=abs(be)) AS ties,
    count(*) FILTER(WHERE comparable AND abs(me)>abs(be)) AS baselineBetter,
    count(*) FILTER(WHERE ${reviewGroups.modelDeliveryMiss.where}) AS allModelFalse,
    count(*) FILTER(WHERE ${reviewGroups.baselineDeliveryMiss.where}) AS allBaseFalse
    FROM classified`).get(...params, asOf);
  return {
    asOf, total: row.total, open: row.open, overdue: row.overdue, comparable: row.comparable,
    changed: row.changed, demandLimited: row.demandLimited,
    model: { mae: row.modelMae, bias: row.modelBias, falsePass: row.modelFalse, falsePassDenominator: row.modelDenom },
    baseline: { mae: row.baseMae, bias: row.baseBias, falsePass: row.baseFalse, falsePassDenominator: row.baseDenom },
    modelBetter: row.modelBetter, baselineBetter: row.baselineBetter, ties: row.ties,
    allRecorded: { count: row.total-row.open, modelFalsePass: row.allModelFalse, baselineFalsePass: row.allBaseFalse },
  };
}
// Compare first and current outcomes per shift. Intermediate revisions must not
// turn one shift into several acceptance decisions. Its first correction and
// atomic current version suffice even when its audit chain spans many pages.
export function shiftCorrectionSummary(db, projectId, pilotId) {
  const row = db.prepare(`SELECT COALESCE(sum(json_extract(t.record,'$.actualVersion')-1),0) AS entries,
      count(*) AS revisedTrials,
      count(*) FILTER (WHERE json_extract(c.record,'$.before.comparison.actualMetTarget')=0
        AND json_extract(t.record,'$.comparison.actualMetTarget')=1) AS upgraded,
      count(*) FILTER (WHERE json_extract(c.record,'$.before.comparison.actualMetTarget')=1
        AND json_extract(t.record,'$.comparison.actualMetTarget')=0) AS downgraded
    FROM shift_trial_corrections c JOIN shift_trials t ON t.id=c.trialId AND t.projectId=c.projectId
    WHERE c.version=2 AND c.projectId=?` + (pilotId ? ' AND t.pilotId=?' : ''))
    .get(...(pilotId ? [projectId,pilotId] : [projectId]));
  return { ...row };
}

function closedCohort(actual, comparison) {
  if (actual.conditions === 'changed') return '工况变化';
  return comparison.demandLimited ? '供单受限' : '可比';
}

function csvCell(value) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  const text = String(value);
  // Spreadsheet programs can execute a formula even inside a properly quoted CSV cell.
  const literal = /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + literal.replaceAll('"','""') + '"';
}
const headers = ['项目ID','班次编号','归档名称','冻结时间 UTC','计划开始 UTC','计划结束 UTC','选用预测','模型预测件数','基线件数','基线来源','目标件数','可供交付件数','实际交付件数','实绩来源','实绩登记 UTC','工况','工况变化说明','可比性','模型误差件','基线误差件','验收ID','归档ID','实验ID','当前实绩版本','更正次数'];
function trialCells(t, asOf) {
  const a=t.actual, c=t.comparison;
  const cohort = a ? closedCohort(a,c) : t.plannedEnd <= asOf ? '已到期待回填' : '等待班次结束';
  const version = t.actualVersion ?? (a ? 1 : 0);
  return [t.projectId, t.shiftRef, t.pilotName, t.createdAt, t.plannedStart, t.plannedEnd,
    t.basis === 'nominal' ? '名义工况' : '耗时上浮', t.predictedUnits, t.baselineUnits,
    t.baselineSource, t.targetUnits, a?.availableUnits, a?.actualUnits, a?.sourceNote, a?.recordedAt,
    a ? (a.conditions === 'matched' ? '与计划一致' : '已变化') : '', a?.deviationNote, cohort,
    c?.modelErrorUnits, c?.baselineErrorUnits, t.id, t.pilotId, t.runId, version, Math.max(0,version-1)];
}
export function* shiftTrialLedger(db, projectId, pilotId, asOf) {
  const {from,params} = scope(projectId, pilotId);
  yield '\uFEFF' + headers.join(',') + '\r\n';
  // The caller owns a dedicated read transaction for the entire download.
  for (const row of db.prepare('SELECT record' + from + ' ORDER BY createdAt DESC,id DESC').iterate(...params)) {
    yield trialCells(JSON.parse(row.record),asOf).map(csvCell).join(',') + '\r\n';
  }
}

function reviewSelection(projectId,pilotId,asOf,cohort) {
  if (!Object.hasOwn(reviewGroups,cohort)) throw new RangeError('Unknown shift review cohort');
  const group=scanGroups[cohort], {from,params}=scope(projectId,pilotId);
  const source = from+' AND '+group.where;
  if (cohort==='overdue') params.push(asOf);
  return {source,params,order:' ORDER BY '+(group.priority ? group.priority+', ' : '')+'createdAt DESC,id DESC'};
}

// The HTTP caller holds a read transaction for the count and the page.
export function shiftTrialReviewPage(db,projectId,pilotId,asOf,cohort='all',page=1) {
  const {source,params,order}=reviewSelection(projectId,pilotId,asOf,cohort);
  const total=db.prepare('SELECT count(*) AS total'+source).get(...params).total;
  const limit=12, pages=Math.ceil(total/limit);
  const rows=page>pages ? [] : db.prepare('SELECT record'+source+order+' LIMIT ? OFFSET ?').all(...params,limit,(page-1)*limit);
  const data=rows.map(row=>{
    const trial=JSON.parse(row.record);
    trial.actualVersion ??= trial.status==='closed' ? 1 : 0;
    return trial;
  });
  return {data,meta:{cohort,asOf,page,limit,total,pages}};
}

export function* shiftTrialReviewLedger(db,projectId,pilotId,asOf,cohort='all') {
  const {source,params,order}=reviewSelection(projectId,pilotId,asOf,cohort);
  yield '\uFEFF'+[...headers,'筛选口径','复核时点 UTC','目标缺口件'].join(',')+'\r\n';
  for (const row of db.prepare('SELECT record'+source+order).iterate(...params)) {
    const t=JSON.parse(row.record);
    const gap=t.actual ? Math.max(0,t.targetUnits-t.actual.actualUnits) : null;
    yield [...trialCells(t,asOf),reviewGroups[cohort].label,asOf,gap].map(csvCell).join(',')+'\r\n';
  }
}
const evidenceFields = ['实际件数','可供件数','工况','工况说明','可比性','目标结果','模型误差件','基线误差件','实绩来源','登记人ID','登记时间 UTC'];
function evidenceCells({actual,comparison}) {
  return [actual.actualUnits,actual.availableUnits,actual.conditions === 'matched' ? '与计划一致' : '已变化',
    actual.deviationNote,closedCohort(actual,comparison),comparison.actualMetTarget ? '达标' : '未达标',
    comparison.modelErrorUnits,comparison.baselineErrorUnits,actual.sourceNote,actual.recordedBy,actual.recordedAt];
}

export function* shiftCorrectionLedger(db, projectId, pilotId) {
  const columns = ['项目ID','班次编号','归档ID','验收ID','更正ID','前版本','后版本','更正原因','更正时间 UTC','更正人ID',
    '冻结模型预测件数','冻结基线件数','目标件数',...evidenceFields.map(f => '更正前'+f),...evidenceFields.map(f => '更正后'+f)];
  yield '\uFEFF' + columns.join(',') + '\r\n';
  const rows = db.prepare(`SELECT c.record, t.shiftRef, t.pilotId,
      json_extract(t.record,'$.predictedUnits') AS model,json_extract(t.record,'$.baselineUnits') AS baseline,
      json_extract(t.record,'$.targetUnits') AS target
    FROM shift_trial_corrections c JOIN shift_trials t ON t.id=c.trialId AND t.projectId=c.projectId
    WHERE c.projectId=?` + (pilotId ? ' AND t.pilotId=?' : '') + ' ORDER BY c.createdAt DESC,c.trialId,c.version DESC')
    .iterate(...(pilotId ? [projectId,pilotId] : [projectId]));
  for (const row of rows) {
    const c = JSON.parse(row.record);
    yield [c.projectId,row.shiftRef,row.pilotId,c.trialId,c.id,c.previousVersion,c.version,c.reason,c.recordedAt,
      c.recordedBy,row.model,row.baseline,row.target,...evidenceCells(c.before),...evidenceCells(c.after)]
      .map(csvCell).join(',') + '\r\n';
  }
}

export function mountShiftTrialReview(app, { db, store, project, route, ok, now, anchorKey }) {
  const prefix = '/api/v1/projects/:id/';
  app.get(prefix+'shift-trial-summary', route((req,res) => {
    const p = project(req,req.params.id);
    const {pilotId} = filter.parse(req.query);
    res.set('Cache-Control','private, no-store');
    let summary, corrections;
    db.exec('BEGIN');
    try {
      summary = shiftTrialSummary(db,p.id,pilotId,now());
      corrections = shiftCorrectionSummary(db,p.id,pilotId);
    } finally { db.exec('ROLLBACK'); } // Release the synchronous read snapshot.
    ok(res,summary,{corrections});
  }));
  app.get(prefix+'shift-trial-review', route((req,res) => {
    res.set('Cache-Control','private, no-store');
    db.exec('BEGIN');
    try {
      const p=project(req,req.params.id);
      const {pilotId,cohort,page,snapshot}=reviewQuery.parse(req.query);
      const anchor=resolveReviewAnchor(db,p.id,pilotId,cohort,now(),snapshot,anchorKey);
      const {data,meta}=shiftTrialReviewPage(db,p.id,pilotId,anchor.asOf,cohort,page);
      ok(res,data,{...meta,snapshot:anchor.snapshot});
    } finally { db.exec('ROLLBACK'); }
  }));
  const download = (filename, ledger, query=filter) => route(async (req,res) => {
    const p = project(req,req.params.id);
    const {pilotId,cohort,snapshot} = query.parse(req.query);
    const reader = new DatabaseSync(resolve(store,'platform.sqlite'), {readOnly:true});
    try {
      reader.exec('BEGIN');
      const asOf = cohort ? resolveReviewAnchor(reader,p.id,pilotId,cohort,now(),snapshot,anchorKey).asOf : now();
      res.attachment(filename).set('Content-Type','text/csv; charset=utf-8').set('Cache-Control','private, no-store');
      await pipeline(Readable.from(ledger(reader,p.id,pilotId,asOf,cohort)),res);
    } catch(error) {
      if (!res.destroyed) throw error;
    } finally { reader.close(); }
  });
  app.get(prefix+'shift-trial-review.csv',download('RelVerify3D-shift-review.csv',shiftTrialReviewLedger,reviewFilter));
  app.get(prefix+'shift-trial-ledger.csv',download('RelVerify3D-shift-ledger.csv',shiftTrialLedger));
  app.get(prefix+'shift-trial-corrections.csv',download('RelVerify3D-shift-corrections.csv',shiftCorrectionLedger));
}
