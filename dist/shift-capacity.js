// Single-device, serial work orders. A completed order means one whole transfer,
// regardless of how many intermediate stations were visited.
import { analyzeRun } from './experiment-analysis.js';
import { DEVICES } from './mission-engine.js';

const million = 1e6;
const schema = 'relverify3d.shift-capacity.v1';
const distance = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
function invalid(message) {
  throw Object.assign(new RangeError(message), {status:422, code:'INVALID_SHIFT_INPUT'});
}
function bounded(value, min, max, label, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) invalid(label+'超出有效范围。');
  return value;
}
function duration(n,label) {
  // Leave room for up to 100% elapsed-time growth and adding a return interval.
  return bounded(n,0,Number.MAX_SAFE_INTEGER/(4*million),label);
}
function readInputs(input) {
  if (!input || !['single','repeat'].includes(input.mode)) invalid('请选择单次或重复周转。');
  const {mode,shiftMinutes,reserveMinutes,unitsPerOrder,targetUnits,delayPercent} = input;
  bounded(shiftMinutes,0,1440,'班长');if (shiftMinutes===0) invalid('班长须大于零。');
  bounded(reserveMinutes,0,shiftMinutes,'预留分钟数');
  bounded(unitsPerOrder,1,1e8,'每单件数',true);
  bounded(targetUnits,1,1e8,'目标件数',true);
  bounded(delayPercent,0,100,'耗时额外上浮百分比');
  let resetSeconds = null;
  if (mode==='repeat' && input.resetSeconds!=null) resetSeconds=duration(input.resetSeconds,'复位秒数');
  return {mode,shiftMinutes,reserveMinutes,unitsPerOrder,targetUnits,delayPercent,resetSeconds};
}
// Integer microseconds keep exact-fit work orders in the shift. Round work up and
// available time down. Snap only floating-point roundoff at integer boundaries.
function micros(seconds, round) {
  const v=seconds*million, nearest=Math.round(v);
  return Math.abs(v-nearest)<=2*Number.EPSILON*Math.max(1,Math.abs(v)) ? nearest : round(v);
}
function capacityCase(inputs, availableSeconds, orderSeconds, resetSeconds, scale) {
  const available=micros(availableSeconds,Math.floor);
  const work=Math.max(1,micros(orderSeconds*scale,Math.ceil)), reset=micros(resetSeconds*scale,Math.ceil);
  const requiredOrders=Math.ceil(inputs.targetUnits/inputs.unitsPerOrder);
  // First delivery starts ready, last delivery ends the shift without another reset.
  let orders=0;
  if (work<=available) orders=inputs.mode==='single' ? 1 : 1+Math.floor((available-work)/(work+reset));
  const units=orders*inputs.unitsPerOrder;
  if (!Number.isSafeInteger(units)) invalid('计时与件数的组合超过可精确表示的范围。');
  const used=orders*work+Math.max(0,orders-1)*reset;
  const reachableByMode=inputs.mode==='repeat' || requiredOrders===1;
  const targetSeconds=requiredOrders*(work/million)+(requiredOrders-1)*(reset/million);
  return {orders,units,usedSeconds:used/million,spareSeconds:(available-used)/million,
    targetSlackSeconds:reachableByMode ? available/million-targetSeconds : null};
}
// Invert the same finite-shift budget to give a stopwatch acceptance threshold.
function targetPace(inputs, availableSeconds, orderSeconds, requiredOrders) {
  if (inputs.mode==='single' && requiredOrders>1) return null;
  const budget=micros(availableSeconds,Math.floor);
  const order=Math.max(1,micros(orderSeconds,Math.ceil));
  const returns=requiredOrders-1;
  // Divide before multiplying untrusted cycle counts. A negative residual means
  // no feasible threshold, whereas zero is a genuine exact-fit reset allowance.
  function allowance(fixed, count, intervals) {
    if (!intervals || (count>0 && fixed>Math.floor(budget/count))) return null;
    return Math.floor((budget-count*fixed)/intervals)/million;
  }
  return {
    maxResetSeconds:allowance(order,requiredOrders,returns),
    maxOrderSeconds:returns===0 || inputs.resetSeconds!==null
      ? allowance(micros(inputs.resetSeconds??0,Math.ceil),returns,requiredOrders) : null,
  };
}
function largestComponent(elapsed, service, wait, reset) {
  return [
    {kind:'service',label:'站内作业',secondsPerOrder:service},
    {kind:'wait',label:'仿真等待',secondsPerOrder:wait},
    {kind:'execution',label:'行驶及其余执行',secondsPerOrder:Math.max(0,elapsed-service-wait)},
    {kind:'reset',label:'批间返程与复位',secondsPerOrder:reset},
  ].reduce((a,b)=>b.secondsPerOrder>a.secondsPerOrder?b:a);
}

// Ignore all obstacles and acceleration; allow either end of each leg to use
// its capture radius. Any completed work order still has to cover these gaps
// and serve its stations. Recorded waiting time is intentionally excluded.
function minimumOrderDuration(result,config,cap) {
  const radius=config.device==='car' ? .000002 : config.arrivalTolerance_m ?? .1;
  const goals=new Map(result.world.goals.map(g=>[g.id,g]));
  const schedule=result.world.operations?.serviceSeconds;
  let position=result.world.start, previousRadius=0, travel=0, service=0;
  for (const id of result.metrics.completed) {
    const goal=goals.get(id);
    travel+=Math.max(0,distance(position,goal.pos)-previousRadius-radius);
    service+=goal.service_s ?? (schedule && Object.hasOwn(schedule,id) ? schedule[id] : 0);
    position=goal.pos;previousRadius=radius;
  }
  return travel/cap+service;
}

export function assessShiftCapacity(run,input) {
  const inputs=readInputs(input), result=run?.result, metrics=result?.metrics, config=run?.config ?? result?.config;
  const availableSeconds=Math.max(0,(micros(inputs.shiftMinutes*60,Math.floor)-micros(inputs.reserveMinutes*60,Math.ceil))/million);
  const base={schema,status:'ineligible',reason:null,runId:run?.id ?? null,inputs,availableSeconds,
    orderSeconds:null,requiredOrders:Math.ceil(inputs.targetUnits/inputs.unitsPerOrder),
    returnDistance_m:null,minimumResetSeconds:null,minimumOrderSeconds:null,targetPace:null,nominal:null,conservative:null,bottleneck:null};
  const stop=reason=>({...base,reason});
  if (run?.status!=='completed' || result?.source!=='server-worker') return stop('需要一份已结束的服务端正式实验。');
  if (!['robot','car','drone'].includes(config?.device)) return stop('班次评估适用于移动设备搬运工单。');
  if (result.config && run.config) {
    const canonical = value => JSON.stringify(value, (_key,v) => v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
    if (canonical(run.config)!==canonical(result.config)) return stop('提交配置与执行配置快照不一致。');
  }
  if (!Array.isArray(result.world?.goals) || !result.world.goals.every(g=>g && typeof g.id==='string') ||
      (config.goals!==undefined && (!Array.isArray(config.goals) || config.goals.some(g=>!g || typeof g!=='object'))))
    return stop('执行记录缺少有效的站点清单。');
  if (!Array.isArray(result.stationObservations) || !result.stationObservations.length ||
      ![result.engineVersion,result.world.geometryHash].every(v=>typeof v==='string' && /^[a-f0-9]{64}$/i.test(v)))
    return stop('缺少到站观测或引擎、场景版本指纹，请按原工单重新提交正式实验。');
  const analysis=analyzeRun(run);
  if (!analysis.eligible) return stop(analysis.label+'。'+analysis.reasons.join(' '));
  if (!Number.isInteger(result.schemaVersion) || result.schemaVersion<6 || !Array.isArray(metrics.handovers) || !metrics.handovers.length)
    return stop('需要保存逐站交接计量的实验，请按原配置复跑。');
  const {simTime,serviceTime_s,waitTime_s}=metrics;
  if (!Number.isFinite(simTime) || simTime<=0 || !Number.isFinite(result.step_s) || result.step_s<=0 ||
      ![serviceTime_s,waitTime_s].every(n=>Number.isFinite(n)&&n>=0) || serviceTime_s+waitTime_s>simTime+1e-6 ||
      !Number.isFinite(config.speed) || config.speed<.25 || config.speed>1.5)
    return stop('工作时间、服务、等待或速度记录不足以核算单批。');
  const ticks=Math.round(simTime/result.step_s);
  const elapsed=ticks*result.step_s;
  if (!Number.isSafeInteger(ticks) || ticks<1 || Math.abs(elapsed-simTime)>1e-6) return stop('用时与保存的仿真步长不一致。');
  const start=result.world.start,end=metrics.handovers.at(-1)?.end_m;
  if (!point(start)||!point(end)) return stop('缺少实际发车位置或最后交接位置。');
  const cap=DEVICES[config.device].maxSpeed*config.speed;
  base.minimumOrderSeconds=minimumOrderDuration(result,config,cap);
  if (!Number.isFinite(base.minimumOrderSeconds) || elapsed+1e-6<base.minimumOrderSeconds) return stop('记录的单批用时低于必经工位与规定作业时长的物理下界。');
  base.orderSeconds=elapsed;
  base.returnDistance_m=distance(start,end);
  base.minimumResetSeconds=base.returnDistance_m/cap;
  base.targetPace=targetPace(inputs,availableSeconds,elapsed,base.requiredOrders);
  if (inputs.mode==='repeat' && inputs.resetSeconds===null)
    return {...base,status:'needs-reset',reason:'重复周转需填写从末站返回并达到下一批可发车状态的完整秒数。'};
  if (inputs.mode==='repeat' && inputs.resetSeconds+1e-9<base.minimumResetSeconds)
    return {...base,status:'needs-reset',reason:'填入的复位时长低于按设备速度上限计算的直线返程下界。'};
  const reset=inputs.resetSeconds ?? 0;
  const nominal=capacityCase(inputs,availableSeconds,elapsed,reset,1);
  const conservative=capacityCase(inputs,availableSeconds,elapsed,reset,1+inputs.delayPercent/100);
  const status=conservative.units>=inputs.targetUnits ? 'meets' : nominal.units>=inputs.targetUnits ? 'sensitive' : 'shortfall';
  const reason={meets:'在给定周转和耗时假设下，慢端估算也达到目标。',sensitive:'名义估算达到目标，耗时上浮后出现缺口。',
    shortfall:inputs.mode==='single'&&base.requiredOrders>1?'该目标需要多批，当前仅评估一次交付。':'在名义耗时下可交付的完整批次数不足。'}[status];
  return {...base,status,reason,nominal,conservative,bottleneck:largestComponent(elapsed,serviceTime_s,waitTime_s,reset)};
}

export function assessFieldSamples(assessed,samples) {
  if (!Array.isArray(samples) || samples.length>50) invalid('现场计时最多可填 50 组。');
  const summary={count:samples.length,minOrderSeconds:null,maxOrderSeconds:null,maxResetSeconds:null,
    minDeviationPercent:null,maxDeviationPercent:null,slowCase:null,status:'empty'};
  if (!samples.length) return summary;
  for (const sample of samples) {
    if (!sample || duration(sample.orderSeconds,'实测单批秒数')<=0) invalid('实测单批秒数须为正数。');
    if (sample.resetSeconds!=null) duration(sample.resetSeconds,'实测复位秒数');
  }
  const order=samples.map(s=>s.orderSeconds), resets=samples.map(s=>s.resetSeconds).filter(x=>x!=null);
  const measured={...summary,minOrderSeconds:Math.min(...order),maxOrderSeconds:Math.max(...order),
    maxResetSeconds:resets.length?Math.max(...resets):null};
  if (assessed?.schema!==schema || !['meets','sensitive','shortfall','needs-reset'].includes(assessed.status) ||
      !Number.isFinite(assessed.orderSeconds) || assessed.orderSeconds<=0) return {...measured,status:'unavailable'};
  const comparison={...measured,minDeviationPercent:100*(measured.minOrderSeconds/assessed.orderSeconds-1),
    maxDeviationPercent:100*(measured.maxOrderSeconds/assessed.orderSeconds-1)};
  if (measured.minOrderSeconds+1e-6<assessed.minimumOrderSeconds)
    return {...comparison,status:'unavailable',reason:'至少一组现场计时低于必经工位与规定作业的用时下界，请核对计时起止点。'};
  if (assessed.inputs.mode==='repeat') {
    if (resets.length!==samples.length) return {...comparison,status:'missing-reset',reason:'至少一组计时缺少可再次发车的完整复位秒数。'};
    if (resets.some(t=>t+1e-9<assessed.minimumResetSeconds)) return {...comparison,status:'unavailable',reason:'至少一组复位计时低于同速直线返程下界。'};
  }
  const slowCase=capacityCase(assessed.inputs,assessed.availableSeconds,measured.maxOrderSeconds,
    assessed.inputs.mode==='repeat' ? measured.maxResetSeconds : 0,1);
  return {...comparison,slowCase,status:'observed'};
}
