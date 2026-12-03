// Rehearsal and recorded jobs share the same execution worker. Only deterministic
// quantities belong in the comparison (planner wall-clock times vary with load).
import { measureReplay,validReplaySignature } from './replay-signature.js';
import { analyzeRun } from './experiment-analysis.js';

export function candidateSpeeds(speed) {
  if (!Number.isFinite(speed) || speed < .25 || speed > 1.5) throw RangeError('速度倍率须在 0.25 至 1.5 之间。');
  const adjust = factor => Math.min(1.5,Math.max(.25,Number((speed*factor).toFixed(6))));
  return [...new Set([adjust(.75),speed,adjust(1.25)])].sort((a,b) => a-b);
}

const signature = object => JSON.stringify(object, (_key,v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
const fields = {missionStatus:'任务终态',assessment:'约束判定',completed:'完成顺序',simTime_s:'仿真用时',
  distance_m:'行驶距离',minClearance_m:'最低净距',overlaps:'包络重叠次数',service_s:'作业时间',
  wait_s:'等待时间',overspeedCount:'区域超速次数',stations:'逐站交接'};
const conditions = {engineVersion:'引擎指纹',geometryHash:'场景几何与作业规则',costModelHash:'学习成本模型',
  step_s:'仿真步长',schemaVersion:'记录格式'};
function provenance(r) {
  return {engineVersion:r.engineVersion,geometryHash:r.world?.geometryHash,costModelHash:r.costModelHash,
    step_s:r.step_s,schemaVersion:r.schemaVersion};
}

export function paceRow(result) {
  const analysis = analyzeRun({config:result.config,status:'completed',result});
  const m = result.metrics;
  return {speed:result.config.speed,replaySignature:result.replaySignature,eligible:analysis.eligible,label:analysis.label,reasons:analysis.reasons,
    facts:{missionStatus:m.status,assessment:analysis.status,completed:m.completed,simTime_s:m.simTime,
      distance_m:m.distance,minClearance_m:m.minClearance,overlaps:m.collisions,service_s:m.serviceTime_s,
      wait_s:m.waitTime_s,overspeedCount:m.zoneViolationCount,stations:(m.handovers ?? []).map(h => ({
        from:h.fromId,to:h.toId,complete:h.complete,arrival_s:h.arrival_s,end_s:h.end_s,served_s:h.served_s,
        start_m:h.start_m,end_m:h.end_m,length_m:h.length_m,
      }))}};
}

export async function runPaceStudy(config, simulate) {
  const rows = [];
  let origin;
  for (const speed of candidateSpeeds(config.speed)) {
    const result = await simulate({...config,speed});
    const current = provenance(result);
    if (origin && signature(current) !== signature(origin)) throw Error('试跑期间场景或模型发生变化，请重新试跑。');
    origin = current;
    rows.push(paceRow(result));
  }
  const qualified = rows.filter(r => r.eligible);
  const shortest = Math.min(...qualified.map(r => r.facts.simTime_s));
  const fastestSpeeds = qualified.filter(r => Math.abs(r.facts.simTime_s-shortest)<1e-8).map(r => r.speed);
  const bestSpeed = fastestSpeeds.includes(config.speed) ? config.speed : fastestSpeeds[0] ?? null;
  return {schema:'relverify3d.pace-study.v1',config,conditions:origin,rows,fastestSpeeds,bestSpeed};
}

export function comparePaceStudy(study, run) {
  const verdict = (status,differences=[]) => ({status,differences});
  if (!study || study.schema !== 'relverify3d.pace-study.v1' || !study.config || typeof study.config !== 'object' ||
      !Number.isFinite(study.config.speed) || study.config.speed < .25 || study.config.speed > 1.5 ||
      !study.conditions || !Array.isArray(study.rows)) return verdict('invalid');
  const speeds = candidateSpeeds(study.config.speed);
  if (speeds.length !== study.rows.length || study.rows.some((r,i) => r?.speed !== speeds[i] || !r.facts ||
      Object.keys(fields).some(k => !Object.hasOwn(r.facts,k)))) return verdict('invalid');
  const result = run?.result, config = run?.config ?? result?.config;
  if (!result?.metrics || !config || !result.world?.geometryHash || !result.engineVersion ||
      !Array.isArray(result.metrics.handovers)) return verdict('unavailable');
  if (result.config && signature(result.config) !== signature(config)) return verdict('conditions',['提交配置与执行快照不一致']);
  const actual = provenance(result);
  const different = Object.entries(conditions).filter(([key]) => !Object.hasOwn(study.conditions,key) ||
    signature(study.conditions[key]) !== signature(actual[key])).map(([,label])=>label);
  const row = study.rows.find(r=>r.speed===config.speed);
  if (!row) different.push('未试算此速度倍率');
  const keys = new Set([...Object.keys(study.config),...Object.keys(config)]);
  for (const k of keys)
    if (k !== 'speed' && signature(study.config[k]) !== signature(config[k])) different.push('配置 '+k);
  if (different.length) return verdict('conditions',different);
  const current = paceRow({...result,config});
  const changed = Object.entries(fields).filter(([k]) => signature(current.facts[k]) !== signature(row.facts[k])).map(([,label])=>label);
  if (current.eligible !== row.eligible) changed.push('约束验收资格');
  return verdict(changed.length?'drift':'matched',changed);
}

// Re-read the selected experiment's captured frames rather than trusting the digest stored with it.
export async function verifyPaceReplay(study,run) {
  const summary = comparePaceStudy(study,run);
  if (!['matched','drift'].includes(summary.status)) return summary;
  const result = run.result, speed = (run.config ?? result.config).speed;
  const expected = study.rows.find(row => row.speed === speed).replaySignature;
  if (expected == null || result.replaySignature == null)
    return summary.status === 'drift' ? summary : {status:'legacyReplay',differences:[]};
  if (!validReplaySignature(expected)) return {status:'invalid',differences:['试跑单轨迹指纹格式']};
  if (!Array.isArray(result.trajectory) || !result.trajectory.length || !globalThis.crypto?.subtle)
    return {status:'unavailable',differences:['缺少完整轨迹或浏览器摘要计算能力']};
  let actual;
  try {actual = await measureReplay(result.trajectory);}
  catch {return {status:'drift',differences:[...summary.differences,'轨迹帧无法核验']};}
  const matches = s => validReplaySignature(s) && actual.sha256 === s.sha256 && actual.frameCount === s.frameCount;
  const differences = [...summary.differences];
  if (!matches(expected)) differences.push('采样轨迹与试跑不同');
  if (!matches(result.replaySignature)) differences.push('原始轨迹帧与保存的指纹不符');
  return {status:differences.length ? 'drift' : 'matched',differences};
}
