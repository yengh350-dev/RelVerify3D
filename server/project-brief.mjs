// Keep the dashboard and shift review independent of trajectory and observation sizes.
import { analyzeRun } from "../dist/experiment-analysis.js";
const PAGE_SIZE = 25;
const measuredResult = `CASE WHEN result IS NULL THEN NULL ELSE json_object(
 'schemaVersion',json_extract(result,'$.schemaVersion'),'metrics',json_extract(result,'$.metrics'), 'world',json_object(
 'start',json_extract(result,'$.world.start'),
 'goals',json_extract(result,'$.world.goals'),'operations',json_extract(result,'$.world.operations'))) END AS result`;
const slimRun = `SELECT id,name,projectId,status,progress,error,config,createdAt,finishedAt,sourceRunId,${measuredResult} FROM runs`;
function parseRun(row) {
  return {...row, config:JSON.parse(row.config), result:row.result ? JSON.parse(row.result) : null};
}
export function projectOverview(db, project) {
  const pid = project.id;
  const counts = db.prepare(`SELECT (SELECT count(*) FROM runs WHERE projectId=?) AS runs,
    (SELECT count(*) FROM scenarios WHERE projectId=?) AS scenarios,
    (SELECT count(*) FROM runs WHERE projectId=? AND status IN ('queued','running')) AS active`).get(pid,pid,pid);
  const runs = db.prepare(slimRun+" WHERE projectId=? ORDER BY createdAt DESC,id DESC LIMIT 5").all(pid).map(parseRun);
  const scenarios = db.prepare("SELECT id,name,json_extract(config,'$.domain') domain,json_extract(config,'$.device') device FROM scenarios WHERE projectId=? ORDER BY updatedAt DESC,id DESC LIMIT 5")
    .all(pid).map(({id,name,domain,device}) => ({id,name,config:{domain,device}}));
  const active = counts.active ? db.prepare("SELECT id FROM runs WHERE projectId=? AND status IN ('queued','running') ORDER BY createdAt ASC,id ASC LIMIT 1").get(pid) : null;
  return {...project, counts, activeRunId:active?.id ?? null, runs, scenarios};
}
const outcomes = {
  verified:["唯一匹配",false], "no-match":["已知对象无匹配",false],
  stale:["旧地图预测",true], ambiguous:["多个匹配",true], inconclusive:["证据不足",true],
};
export function shiftPage(db, project, hours, cursor, clock = new Date()) {
  let end = clock.toISOString(), boundary = null;
  if (cursor) {
    try {
      const key = JSON.parse(Buffer.from(cursor,"base64url").toString());
      const iso = v => typeof v === "string" && new Date(v).toISOString() === v;
      if (key.project !== project.id || key.hours !== hours || !iso(key.end) || key.end > end ||
          !iso(key.date) || key.date > key.end || key.date < new Date(Date.parse(key.end)-hours*3600000).toISOString() ||
          !["mission","relation"].includes(key.kind) || typeof key.id !== "string" || !key.id || key.id.length > 100) throw Error();
      end = key.end; boundary = key;
    } catch {
      throw Object.assign(new Error("交接清单分页已失效，请刷新清单"), {status:422,code:"INVALID_HANDOFF_CURSOR"});
    }
  }
  const start = new Date(Date.parse(end)-hours*3600000).toISOString();
  const keys = [];
  let total = 0;
  for (const [kind,table] of [["mission","runs"],["relation","relation_checks"]]) {
    const where = " FROM "+table+" WHERE projectId=? AND createdAt BETWEEN ? AND ?";
    const params = [project.id,start,end];
    total += db.prepare("SELECT count(*) AS n"+where).get(...params).n;
    let cut = "";
    if (boundary) {
      cut = " AND (createdAt,id,?) < (?,?,?)";
      params.push(kind, boundary.date,boundary.id,boundary.kind);
    }
    keys.push(...db.prepare("SELECT id,createdAt"+where+cut+" ORDER BY createdAt DESC,id DESC LIMIT ?")
      .all(...params,PAGE_SIZE+1).map(row => ({...row,kind})));
  }
  const compare = (a,b) => a===b ? 0 : a>b ? -1 : 1;
  keys.sort((a,b)=>compare(a.createdAt,b.createdAt)||compare(a.id,b.id)||compare(a.kind,b.kind));
  const batch = keys.slice(0,PAGE_SIZE);
  const mission = db.prepare(slimRun+" WHERE projectId=? AND id=?");
  const relation = db.prepare(`SELECT name,json_extract(result,'$.outcome') outcome,
      json_extract(result,'$.steps') steps,json_extract(config,'$.budget') budget FROM relation_checks WHERE projectId=? AND id=?`);
  const rows = batch.map(key => {
    if (key.kind==="mission") {
      const r = parseRun(mission.get(project.id,key.id));
      const a = analyzeRun(r);
      return {...key,name:r.name,status:a.status,label:a.label,detail:a.reasons[0],attention:!["success","pending"].includes(a.status)};
    }
    const r = relation.get(project.id,key.id);
    const [label,attention] = Object.hasOwn(outcomes,r.outcome) ? outcomes[r.outcome] : ["结论缺失",true];
    return {...key,name:r.name,status:r.outcome??"unknown",label,attention,
      detail:Number.isInteger(r.steps) && Number.isInteger(r.budget) ? `观察 ${r.steps} 次，预算 ${r.budget} 次` : "观察次数或预算缺失"};
  });
  const last = batch.at(-1);
  const nextCursor = keys.length > PAGE_SIZE ? Buffer.from(JSON.stringify({project:project.id,hours,end,date:last.createdAt,kind:last.kind,id:last.id})).toString("base64url") : null;
  return {projectId:project.id, projectName:project.name, hours, start, end, readAt:clock.toISOString(),total,rows,nextCursor};
}
