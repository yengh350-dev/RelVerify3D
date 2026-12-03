/** Explain persisted evidence only. Suggestions are checks, not inferred causes. */
import { analyzeRun } from './experiment-analysis.js';
const finite = v => typeof v === 'number' && Number.isFinite(v);
export const EVENT_LABELS = {gear_stop:'换向停车',ordering:'任务排序',collision:'包络重叠风险',zone_violation:'区域超速',error:'执行问题',wait:'等待',replan:'重新规划',interlock:'监控拦截',service_start:'作业开始',service_complete:'作业完成',arrive:'完成任务点',complete:'任务结束',plan:'路径规划',pause:'暂停',resume:'继续',phase:'动作阶段',attach:'理想附着',release:'理想释放'};
const issueKinds = new Set(['error','collision','wait','replan','interlock','zone_violation']);
const taskKinds = new Set(['arrive','service_start','service_complete','complete']);
export function diagnosticEventMatches(kind, filter) {
  return filter === 'issues' ? issueKinds.has(kind) : filter === 'tasks' ? taskKinds.has(kind) : true;
}
const time = v => finite(v) && v >= 0;
const position = p => Array.isArray(p) && p.length === 3 && p.every(finite);
function validEpisode(e) {
  return e && time(e.start_s) && time(e.end_s) && time(e.worstFrom_s) && time(e.worstTo_s) &&
    e.start_s <= e.worstFrom_s && e.worstFrom_s <= e.worstTo_s && e.worstTo_s <= e.end_s &&
    (e.nextNonnegativeStepEnd_s == null || (time(e.nextNonnegativeStepEnd_s) && e.nextNonnegativeStepEnd_s >= e.end_s)) &&
    finite(e.minimum_m) && e.minimum_m < 0 && position(e.from_m) && position(e.to_m) &&
    ['obstacle','dynamic','boundary'].includes(e.proxy?.kind) && (e.proxy.id === null || typeof e.proxy.id === 'string');
}
export function recordedFrameTimes(frames) {
  if (!Array.isArray(frames)) return [];
  return frames.filter(f=>time(f?.t) && position(f.pos)).map(f=>f.t).sort((a,b)=>a-b);
}
// Use the actual preceding frame. Floating-point simulation clocks and worker
// frame stamps can differ by a few ulps. Requests beyond stored coverage stay unlinked.
export function precedingReplayFrame(times, requested) {
  if (!time(requested) || !times.length || requested < times[0]-1e-8 || requested > times.at(-1)+1e-8) return null;
  let low=0, high=times.length;
  while (low<high) {
    const mid=low+Math.floor((high-low)/2);
    if (times[mid]<=requested+1e-8) low=mid+1;
    else high=mid;
  }
  return low ? times[low-1] : null;
}
// Historic logs have onset events and a sampled running minimum, neither of
// which supplies the exit time, the obstacle identity or the exact worst step.
function clearanceEvidence(result, modelled, events) {
  const m = result.metrics || {};
  const countsAgree = Number.isInteger(m.collisions) && m.collisions >= 0;
  const episodes = result.clearanceEpisodes;
  const numbered = modelled && countsAgree && Array.isArray(episodes) && episodes.length === m.collisions &&
    episodes.every((e,i) => validEpisode(e) && (i === 0 || episodes[i-1].end_s <= e.start_s));
  if (numbered) {
    const worst=episodes.reduce((a,b) => !a || b.minimum_m<a.minimum_m ? b : a,null);
    const matchesMinimum=worst ? finite(m.minClearance) && Math.abs(worst.minimum_m-m.minClearance)<=1e-8
      : !finite(m.minClearance) || m.minClearance>=0;
    if (matchesMinimum) return {basis:'swept-intervals',episodes,onsetTimes_s:[],
      lowestRecordedAt_s:worst?.worstTo_s ?? sampledMinimumTime(result)};
  }
  if (!modelled) return {basis:'unmodelled',episodes:[],onsetTimes_s:[],lowestRecordedAt_s:null};
  const onsets = events.filter(e=>e.kind==='collision').map(e=>e.t);
  return {basis:onsets.length?'onset-events':'aggregate-only',episodes:[],onsetTimes_s:onsets,
    lowestRecordedAt_s:sampledMinimumTime(result)};
}
function sampledMinimumTime(result) {
  const minimum=result.metrics?.minClearance;
  if (!finite(minimum) || !Array.isArray(result.trajectory)) return null;
  let earliest=null;
  for (const f of result.trajectory)
    if (time(f?.t) && position(f.pos) && finite(f.minClearance) && Math.abs(f.minClearance-minimum)<=1e-8 &&
        (earliest===null || f.t<earliest)) earliest=f.t;
  return earliest;
}
export function diagnoseRun(run = {}) {
  const result=run.result || {}, m=result.metrics || {}, config=run.config || result.config || {}, analysis=analyzeRun(run);
  const events=Array.isArray(result.events) ? result.events.filter(e=>finite(e?.t)&&e.t>=0) : [];
  const risk=clearanceEvidence(result,analysis.collisionChecksModelled,events);
  const findings=[];
  const add=(id,title,evidence,next,kinds=[])=>{const event=events.find(e=>kinds.includes(e.kind));findings.push({id,title,evidence,next,time:event?.t??null});};
  if (['failed','interrupted','cancelled'].includes(run.status)) add('job','计算没有形成完整结果',run.error||analysis.label,'检查本地服务状态，保留原记录，复制配置后重新提交。');
  if (m.status==='blocked') add('blocked','任务受阻',events.find(e=>e.kind==='error')?.text||'运行记录报告 blocked。','打开事件位置，复制配置后校核目标、通道与设备包络。记录本身不能确定唯一原因。',['error']);
  if (m.status==='timeout') add('timeout','任务达到时间上限','运行记录报告 timeout。','检查等待与重规划事件，并用同配置关闭移动障碍做对照，不能把部分短路径当作改善。',['error']);
  if (finite(m.zoneViolationCount)&&m.zoneViolationCount>0) add('speed','存在区域超速',`${m.zoneViolationCount} 次；持续时间 ${finite(m.zoneViolationTime_s)?m.zoneViolationTime_s.toFixed(2)+' s':'未记录'}。`,'核对原始规则快照、限速边界与预测减速条件。',['zone_violation']);
  if (analysis.collisionChecksModelled && finite(m.minClearance)&&finite(config.margin)&&m.minClearance<config.margin-1e-6) {
    const anchor = risk.lowestRecordedAt_s;
    const at = anchor === null ? '' : risk.episodes.length ? '可定位最低下界所在的校核步。' : '可定位首次保存该累计下界的采样帧。';
    findings.push({id:'clearance',title:'间距低于配置要求',time:anchor,
      evidence:`记录下界 ${m.minClearance.toFixed(3)} m，要求 ${config.margin.toFixed(3)} m。${at}`,
      next:'核对场景包络、运动条件和任务目标。该下界用于模拟风险复查。'});
  }
  if (finite(m.emergencyStops)&&m.emergencyStops>0) add('interlock','执行使用了理想停驻',`监控拦截 ${m.emergencyStops} 次。`,'检查拦截前的控制与制动距离；不把最终瞬时停驻解释为实机制动能力。',['interlock']);
  if (finite(m.waitTime_s)&&m.waitTime_s>0) add('wait','运行中存在等待',`累计 ${m.waitTime_s.toFixed(2)} s。`,'结合事件与轨迹检查通行瓶颈，必要时调整任务顺序后做同条件对照。',['wait']);
  if (analysis.status==='unknown'||analysis.status==='unmodelled') add('evidence','结论有证据边界',analysis.reasons.join(' '),'缺失值保留为未记录；需要当前能力的实验应在当前版本重新运行。');
  const goals=Array.isArray(result.world?.goals)?result.world.goals:[];
  const completed=new Set(Array.isArray(m.completed)?m.completed:[]);
  return {schema:'relverify3d.diagnostics.v1',basis:'stored-evidence',findings,
    runId:run.id ?? null,projectId:run.projectId ?? null,templateId:config.templateId ?? null,
    clearance:{...risk,minimum_m:analysis.collisionChecksModelled && finite(m.minClearance)?m.minClearance:null,
      requestedMargin_m:finite(config.margin)?config.margin:null,count:analysis.collisionChecksModelled && Number.isInteger(m.collisions) && m.collisions>=0?m.collisions:null,
      geometryHash:result.world?.geometryHash ?? null},
    tasks:goals.map(g=>({id:g.id,name:g.name||g.id,completed:completed.has(g.id),requiredService_s:finite(result.world?.operations?.serviceSeconds?.[g.id])?result.world.operations.serviceSeconds[g.id]:null})),
    events:events.map((e,i)=>({...e,index:i,label:EVENT_LABELS[e.kind]||e.kind||'事件'})),
    coverage:{frames:Array.isArray(result.trajectory)?result.trajectory.filter(f=>time(f?.t)).length:0,events:events.length,metricVersion:m.metricVersion||'未记录',engineVersion:result.engineVersion||'未记录'},
    summary:findings.length?'以下内容来自已保存记录；建议用于复查，不自动认定根因。':'当前记录未触发专项复查项。任务有效性仍以上方结果说明为准。'};
}
