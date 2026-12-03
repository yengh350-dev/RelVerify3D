// Interpret the saved counters and pose measurements without changing the underlying run.
const validNumber = n => Number.isFinite(n) && n >= 0;
const vector = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const close = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 1e-6;
const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));

function arrivalAgrees(leg, goal, observations, radius) {
  const matches = observations?.filter(o => o?.goalId === goal.id && o.phase === 'station-arrival');
  if (leg.arrival_s === null) return !matches?.length && !leg.complete && leg.served_s <= 1e-6;
  if (!validNumber(leg.arrival_s) || leg.arrival_s < leg.start_s || leg.arrival_s > leg.end_s ||
      leg.served_s > leg.end_s - leg.arrival_s + 1e-6 ||
      !vector(goal.pos) || distance(leg.end_m,goal.pos) > radius + 1e-6) return false;
  if (!matches) return true; // Compact list responses retain the goal and handover positions.
  return matches.length === 1 && Number.isFinite(matches[0].time_s) && close(matches[0].time_s,leg.arrival_s) &&
    vector(matches[0].position_m) && distance(leg.end_m,matches[0].position_m) <= 1e-6;
}

// Workers serialize frame and event clocks to hundredths; the ledger keeps full precision.
function reviewStop(result, config, planned, rows, done, byId) {
  const m = result.metrics;
  const at = +m.simTime.toFixed(2);
  const last = rows.at(-1);
  const active = last && !last.complete ? last : null;
  const pending = planned.filter(g => !done.includes(g.id) && g.id !== active?.toId);
  const schedule = result.world?.operations?.serviceSeconds;
  const required = g => g.service_s ?? (schedule && Object.hasOwn(schedule,g.id) ? schedule[g.id] : 0);
  const unstarted = [];
  for (const g of pending) {
    if (!validNumber(required(g)) || !Array.isArray(g.after ?? []) || (g.after ?? []).some(id=>!byId.has(id)))
      return {problem:'pending-station',issue:g.id};
    unstarted.push({id:g.id,name:g.name || g.id,required_s:required(g),missingPredecessors:(g.after ?? []).filter(id => !done.includes(id))});
  }
  const frame = Array.isArray(result.trajectory) ? result.trajectory.at(-1) : null;
  if (result.trajectory !== undefined) {
    const end = last?.end_m ?? result.world?.start;
    if (!frame || !close(frame.t,at) || !vector(frame.pos) || !vector(end) || distance(frame.pos,end)>1e-6 ||
        !close(frame.distance,m.distance) || !close(frame.serviceTime_s,m.serviceTime_s) ||
        !Array.isArray(frame.completed) || done.length !== frame.completed.length || done.some((id,i)=>id !== frame.completed[i]) ||
        (active && frame.targetId !== active.toId))
      return {problem:'stop-frame',issue:active?.toId ?? null};
    if (active && frame.operationPhase === 'service' &&
        (!validNumber(frame.serviceRemaining_s) || !close(frame.serviceRemaining_s,active.required_s-active.served_s)))
      return {problem:'station-balance',issue:active.toId};
  }
  const matches = Array.isArray(result.events) ? result.events.filter(e =>
    e?.kind === 'error' && validNumber(e.t) && close(e.t,at) && typeof e.text === 'string' && e.text.trim()) : [];
  const phase = active ? (active.arrival_s !== null ? 'at-station' : frame?.operationPhase === 'dispatch-wait' ? 'waiting' : 'assigned') :
    done.length ? 'between-stations' : 'before-first';
  return {stop:{status:m.status,time_s:m.simTime,phase,activeId:active?.toId ?? null,
    nextListedId:config.ordering === 'listed' ? (active?.toId ?? unstarted[0]?.id ?? null) : null,
    remainingAtActive_s:active ? Math.max(0,active.required_s-active.served_s) : null,
    unstarted,terminalFrame_s:frame?.t ?? null,events:matches.map(e=>({time_s:e.t,text:e.text,...(e.evidence?.kind ? {evidence:e.evidence} : {})}))}};
}

export function reviewHandovers(run = {}) {
  const result = run.result ?? {}, metrics = result.metrics ?? {}, config = run.config ?? result.config ?? {};
  const goals = result.world?.goals ?? config.goals;
  const planned = Array.isArray(goals) ? goals : [];
  const schedule = result.world?.operations?.serviceSeconds;
  const rows = [];
  const base = {schema:'relverify3d.handover.v1',runId:run.id ?? null,engineVersion:result.engineVersion ?? null,
    geometryHash:result.world?.geometryHash ?? null,ordering:config.ordering ?? null,configured:planned.map(g => g?.id),rows,issue:null};
  const fail = (issue = null,problem='ledger') => ({...base,status:'inconsistent',issue,problem});
  if (config.device === 'arm') return {...base,status:'unsupported'};
  if (!Array.isArray(metrics.handovers)) return result.schemaVersion >= 6 ? fail() : {...base,status:'unavailable'};
  const samples = result.stationObservations;
  if (samples !== undefined && !Array.isArray(samples)) return fail();
  const byId = new Map(planned.map(g => [g?.id,g]));
  if (!planned.length || byId.size !== planned.length || planned.some(g => !g || typeof g.id !== 'string')) return fail();
  const radius = config.device === 'car' ? 1e-6 : config.arrivalTolerance_m ?? .1;
  if (!validNumber(radius)) return fail();
  const done = [], seen = new Set();
  let previous = null, length = 0, dwell = 0;
  for (const leg of metrics.handovers) {
    const goal = byId.get(leg?.toId);
    if (!goal) return fail(leg?.toId);
    const scheduled = schedule && Object.hasOwn(schedule,goal.id) ? schedule[goal.id] : undefined;
    const required = goal.service_s ?? scheduled ?? 0;
    rows.push({...leg,name:goal.name || goal.id,required_s:required});
    if (scheduled !== undefined && goal.service_s !== undefined && scheduled !== goal.service_s) return fail(goal.id);
    if (seen.has(goal.id) || previous?.complete === false || leg.fromId !== (previous?.toId ?? null) ||
        !vector(leg.start_m) || !vector(leg.end_m) || ![leg.start_s,leg.end_s,leg.served_s,leg.length_m,required].every(validNumber) ||
        typeof leg.complete !== 'boolean' || leg.end_s < leg.start_s || !close(leg.start_s,previous?.end_s ?? 0)) return fail(goal.id);
    const origin = previous?.end_m ?? result.world?.start;
    if ((origin !== undefined && (!vector(origin) || distance(leg.start_m,origin) > 1e-6)) ||
        leg.length_m + 1e-6 < distance(leg.start_m,leg.end_m) || !arrivalAgrees(leg,goal,samples,radius) ||
        (goal.after !== undefined && (!Array.isArray(goal.after) || goal.after.some(id => !done.includes(id)))) ||
        (config.ordering === 'listed' && planned[rows.length-1]?.id !== goal.id)) return fail(goal.id);
    seen.add(goal.id);
    if (leg.complete) done.push(goal.id);
    length += leg.length_m;
    dwell += leg.served_s;
    previous = leg;
  }
  if (!Array.isArray(metrics.completed) || done.length !== metrics.completed.length || done.some((id,i) => id !== metrics.completed[i])) return fail();
  if (samples?.some(o => !o || o.phase !== 'station-arrival' || !seen.has(o.goalId))) return fail();
  const short = rows.find(r => r.complete && r.served_s + 1e-6 < r.required_s);
  if (short) return {...base,status:'short-service',issue:short.toId};
  if (![metrics.simTime,metrics.distance,metrics.serviceTime_s].every(validNumber) ||
      !close(previous?.end_s ?? 0,metrics.simTime) || !close(length,metrics.distance) || !close(dwell,metrics.serviceTime_s))
    return fail(null,'totals');
  if (metrics.status === 'blocked' || metrics.status === 'timeout') {
    if (done.length === planned.length) return fail(null,'terminal-state');
    const inspected = reviewStop(result,config,planned,rows,done,byId);
    if (inspected.problem) return fail(inspected.issue,inspected.problem);
    return {...base,status:'partial',stop:inspected.stop};
  }
  if (metrics.status !== 'completed' || done.length !== planned.length) return fail(null,'terminal-state');
  return {...base,status:'verified'};
}
