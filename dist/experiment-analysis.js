import { reviewHandovers } from './handover-review.js';
/** Pure, browser/server shared interpretation of stored experiment evidence. */
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const measured = (value) => finite(value) ? value : null;
const canonical = (value) => JSON.stringify(normalize(value));
function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalize(value[key])]));
  return value;
}
const vector = (value, length) => Array.isArray(value) && value.length === length && value.every(finite);
const VERSION = "continuous-operations-v3";
const JOB_LABELS = { queued: "排队中", running: "计算中", failed: "执行异常", cancelled: "已取消", interrupted: "运行已中断" };

function validOperationZones(zones, profile) {
  return Array.isArray(zones) && zones.some(z => z?.kind === "speed") &&
    (profile !== "maintenance" || zones.some(z => z?.kind === "keepout")) &&
    zones.every(z => vector(z?.center, 2) && vector(z.size, 2) && z.size.every(n => n > 0) &&
      (z.kind === "keepout" || (z.kind === "speed" && finite(z.speedLimit) && z.speedLimit > 0)));
}

function requiredServiceTime(operations, ids) {
  const schedule = operations.serviceSeconds;
  if (!schedule || typeof schedule !== "object" || Array.isArray(schedule)) return null;
  let seconds = 0;
  for (const id of ids) {
    if (!Object.hasOwn(schedule, id)) {
      // In industrial-ops-v1, T1–T5 have prescribed dwell; other, user-defined stops default to zero.
      if (operations.version === "industrial-ops-v1" && !/^T[1-5]$/.test(id)) continue;
      return null;
    }
    if (!finite(schedule[id]) || schedule[id] < 0) return null;
    seconds += schedule[id];
  }
  return finite(seconds) ? seconds : null;
}

export function analyzeRun(run = {}) {
  const result = run.result || {}, raw = result.metrics || {}, config = run.config || result.config || {};
  const goals = result.world?.goals || config.goals;
  const goalIds = Array.isArray(goals) && goals.length && goals.every((g) => typeof g?.id === "string" && g.id.trim())
    ? goals.map((g) => g.id) : null;
  const completed = new Set(Array.isArray(raw.completed) ? raw.completed : []);
  const totalGoals = goalIds?.length ?? null;
  const completedGoals = goalIds ? goalIds.filter((id) => completed.has(id)).length : completed.size;
  const collisionChecksModelled = raw.collisionChecksModelled === true && config.device !== "arm";
  const metrics = {
    distance: measured(raw.distance), simTime: measured(raw.simTime),
    planningMS: measured(raw.planningMS), expanded: measured(raw.expanded),
    collisions: collisionChecksModelled ? measured(raw.collisions) : null,
    minClearance: collisionChecksModelled ? measured(raw.minClearance) : null,
    serviceTime_s: measured(raw.serviceTime_s), waitTime_s: measured(raw.waitTime_s),
    zoneViolationCount: measured(raw.zoneViolationCount), zoneViolationTime_s: measured(raw.zoneViolationTime_s),
    emergencyStops: measured(raw.emergencyStops),
  };
  const metricVersion = raw.metricVersion || "legacy-v1";
  const base = { completedGoals, totalGoals, completionRate: totalGoals ? completedGoals / totalGoals : null,
    metrics, metricVersion, collisionChecksModelled };
  const finish = (status, label, tone, reasons, eligible = false) =>
    ({ ...base, status, label, tone, eligible, reasons });
  if (["queued", "running"].includes(run.status))
    return finish("pending", JOB_LABELS[run.status], "neutral", ["实验尚未完成，不能比较最终性能。"]);
  if (["failed", "cancelled", "interrupted"].includes(run.status))
    return finish("incomplete", JOB_LABELS[run.status], "warning", [run.error || "实验没有形成完整运行结果。"]);
  if (!run.result || !raw.status)
    return finish("unknown", "结果证据不完整", "neutral", ["缺少运行结果或任务状态。"]);
  if (raw.status !== "completed") {
    const label = raw.status === "timeout" ? "任务超时" : raw.status === "blocked" ? "任务受阻" : "任务未完成";
    if (["timeout","blocked"].includes(raw.status) && config.device !== "arm" && (result.schemaVersion >= 6 || raw.handovers !== undefined)) {
      const review = reviewHandovers(run);
      if (review.status !== "partial")
        return finish("unknown",label+" · 交接证据待核对","warning",["逐站记录、运行总计或停止时的观测存在缺口或矛盾。"]);
    }
    return finish("incomplete",label,"warning", ["未完成全部任务；更短的部分轨迹不能视为路线改进。"]);
  }
  if (!goalIds || new Set(goalIds).size !== goalIds.length)
    return finish("unknown", "任务集合不完整", "warning", ["缺少有效目标集合，无法核对是否完成全部任务。"]);
  if (completedGoals !== totalGoals)
    return finish("incomplete", "部分任务未完成", "warning", [`仅完成 ${completedGoals} / ${totalGoals} 个任务。`]);
  if (completed.size !== totalGoals || raw.completed.length !== completed.size)
    return finish("unknown", "完成记录与任务集合不符", "warning", ["完成记录含有重复任务或任务清单之外的编号。"]);
  // Explicit position requests must agree with the executed snapshot before ranking.
  if (Array.isArray(config.goals) && config.goals.some(g => Array.isArray(g?.pos))) {
    const executed = result.world?.goals;
    const positionsMatch = Array.isArray(executed) && config.goals.length === executed.length &&
      config.goals.every((g,i) => g?.id === executed[i]?.id && vector(g?.pos,3) && vector(executed[i]?.pos,3) &&
        g.pos.every((v,axis) => Math.abs(v-executed[i].pos[axis]) <= 1e-9));
    if (!positionsMatch)
      return finish("unknown","任务坐标快照不一致","warning",["请求站点与已保存的执行坐标或站点顺序无法对应。"]);
  }
  const hasWorkflow = g => g?.action !== undefined || g?.after !== undefined;
  if (Array.isArray(config.goals) && config.goals.some(hasWorkflow)) {
    const recorded = result.world?.goals;
    const signature = rows => rows.map(g => [g?.id, g?.action ?? null,
      Array.isArray(g?.after) ? [...g.after].sort() : g?.after ?? []]);
    if (!Array.isArray(recorded) || canonical(signature(config.goals)) !== canonical(signature(recorded)))
      return finish("unknown", "工序快照不一致", "warning", ["请求中的动作或前置关系与执行快照无法对应。"]);
  }
  if (goals.some(hasWorkflow)) {
    const observedOrder = new Map(raw.completed.map((id, index) => [id, index]));
    for (const goal of goals) {
      const after = goal.after ?? [];
      if (!Array.isArray(after) || after.some(id => !observedOrder.has(id)))
        return finish("unknown", "前置任务证据不完整", "warning", ["记录包含无法核对的前置任务。"]);
      if (after.some(id => observedOrder.get(id) >= observedOrder.get(goal.id)))
        return finish("incomplete", "完成顺序违反工序", "warning", [goal.name + " 必须在 " + after.join("、") + " 完成后执行。"]);
    }
  }
  if (config.ordering==="listed" && raw.completed.some((id,i)=>id!==goalIds[i]))
    return finish("incomplete","未按工单顺序交接","warning",["实际完成顺序与保存的工单顺序不符。"]);
  if (Array.isArray(config.goals) && (config.goals.some(g=>g?.service_s!==undefined) || goals.some(g=>g?.service_s!==undefined)) &&
    config.goals.some((g,i)=>g?.service_s!==goals[i]?.service_s))
    return finish("unknown","作业时长快照不一致","warning",["请求的逐站时长与执行快照不一致。"]);
  if (config.arrivalTolerance_m !== undefined) {
    const evidence=raw.stationAccuracy;
    if (!finite(config.arrivalTolerance_m) || !evidence || evidence.totalCount!==totalGoals ||
      evidence.measuredCount!==totalGoals || !finite(evidence.max_mm) || evidence.max_mm<0 ||
      evidence.tolerance_mm!==config.arrivalTolerance_m*1000)
      return finish("unknown","到站精度证据不足","warning",["缺少与本次控制半径对应的完整到站测量。"]);
    if (evidence.max_mm > evidence.tolerance_mm)
      return finish("incomplete","到站位置超差","warning",["至少一个站点的已测位置偏差超过配置的到站判定半径。"]);
  }
  if (raw.collisionChecksModelled === false || config.device === "arm")
    return finish("unmodelled", "已完成 · 碰撞未建模", "neutral", ["运动学任务已完成；碰撞、接触或自碰撞未建模，不能据此判定安全成功。"]);
  if (!collisionChecksModelled || metrics.collisions === null || metrics.minClearance === null)
    return finish("unknown", "已完成 · 间距证据不足", "warning", ["缺少碰撞检查标记、碰撞次数或最小规划间距。"]);
  if (metrics.collisions > 0)
    return finish("unsafe", "已完成 · 存在包络重叠", "danger", [`记录到 ${metrics.collisions} 次规划包络重叠。`]);
  if (!finite(config.margin) || config.margin < 0)
    return finish("unknown", "已完成 · 约束不完整", "warning", ["缺少实验要求的规划间距，无法核验约束。"]);
  if (metrics.minClearance < config.margin - 1e-6)
    return finish("unsafe", "已完成 · 间距不足", "danger", [
      `最小间距 ${metrics.minClearance.toFixed(3)} m，低于要求 ${config.margin.toFixed(3)} m。`]);
  if ([metrics.distance, metrics.simTime, metrics.planningMS, metrics.expanded, metrics.collisions].some((v) => v === null || v < 0) ||
    !Number.isSafeInteger(metrics.expanded))
    return finish("unknown", "已完成 · 指标不完整", "warning", ["路程、时间或计算成本存在缺失/非法值；保留缺失值，不补零。"]);
  const operations = result.world?.operations;
  const profile = config.operationProfile || "baseline";
  if (operations && operations.profile !== profile)
    return finish("unknown", "工况记录不一致", "warning", ["配置的工况与运行时保存的作业规则不一致。"]);
  if (profile !== "baseline") {
    if (!operations || !validOperationZones(operations.zones, profile) ||
      [metrics.serviceTime_s, metrics.waitTime_s, metrics.zoneViolationCount, metrics.zoneViolationTime_s].some(v => v === null || v < 0))
      return finish("unknown", "已完成 · 作业规则证据不足", "warning", ["缺少一致的工况快照、服务耗时或区域规则记录。"]);
    if (metrics.zoneViolationCount > 0 || metrics.zoneViolationTime_s > 1e-6)
      return finish("unsafe", "已完成 · 存在区域超速", "danger", [`记录到 ${metrics.zoneViolationCount} 次区域超速，累计 ${metrics.zoneViolationTime_s.toFixed(3)} s。`]);
    const requiredService = requiredServiceTime(operations, goalIds);
    if (requiredService === null)
      return finish("unknown", "任务停留规则不完整", "warning", ["无法从已存规则核对任务要求的停留秒数。"]);
    if (metrics.serviceTime_s + metrics.waitTime_s > metrics.simTime + 1e-6)
      return finish("unknown", "作业时间记录不一致", "warning", ["作业和等待的累计时间超过本次仿真总时长。"]);
    if (metrics.serviceTime_s + 1e-6 < requiredService)
      return finish("incomplete", "作业停留未完成", "warning", [`记录作业 ${metrics.serviceTime_s.toFixed(2)} s；当前任务要求 ${requiredService.toFixed(2)} s。`]);
  }
  if (result.schemaVersion>=6 || raw.handovers!==undefined) {
    const review=reviewHandovers(run);
    if(review.status==='short-service')return finish("incomplete","站点作业时长不足","warning",[review.issue+" 的实际作业时间低于工单要求。"]);
    if(review.status!=='verified')return finish("unknown","逐站交接记录不完整","warning",["工单、交接时刻或逐站计量未能核对。"]);
  }
  return finish("success", "已完成 · 满足已建模约束", "success",
    ["所有任务均已完成，且满足已知几何上的规划包络与间距检查；不代表实机安全认证。"], true);
}

export function compareRuns(runs = []) {
  const analyses = runs.map((run, index) => ({ id: run.id ?? `run-${index + 1}`, ...analyzeRun(run) }));
  const differences = [], reasons = [];
  const compare = (field, label, values, valid = () => true) => {
    if (values.some((value) => !valid(value))) {
      differences.push({ field, label, values, missing: true });
      reasons.push(`${label}缺失或不完整，无法核验同条件。`);
    } else if (new Set(values.map(canonical)).size > 1) {
      differences.push({ field, label, values });
      reasons.push(`${label}不同，结果差异不能仅归因于任务顺序策略。`);
    }
  };
  if (runs.length < 2) reasons.push("至少选择两次实验进行对照。");
  const configs = runs.map((run) => run.config || run.result?.config || {});
  for (const [field, label] of [["domain", "场景类型"], ["device", "设备类型"]])
    compare(field, label, configs.map((c) => c[field]), (v) => typeof v === "string" && !!v);
  for (const [field, label] of [["speed", "速度倍率"], ["margin", "要求间距"]])
    compare(field, label, configs.map((c) => c[field]), (v) => finite(v) && (field === "speed" ? v > 0 : v >= 0));
  if (configs.some(c=>c.arrivalTolerance_m !== undefined))
    compare("arrivalTolerance_m","到站判定半径",configs.map(c=>c.arrivalTolerance_m ?? .1),v=>finite(v)&&v>=.005&&v<=.1);
  compare("dynamic", "移动障碍条件", configs.map((c) => c.dynamic), (v) => typeof v === "boolean");
  compare("layout", "场景布局", configs.map((c) => c.layout || "legacy"));
  compare("operationProfile", "工业工况", configs.map((c) => c.operationProfile || "baseline"));
  compare("facility", "设施布置", configs.map(c => c.facility || null));
  if (configs.some((c) => c.domain === "barn"))
    compare("mapId", "BARN 地图", configs.map((c) => c.mapId), (v) => Number.isInteger(v) && v >= 0);
  // The listed vehicle policy also changes reverse-path recovery and gear changes.
  if (configs.every(c => c.device === "car") && configs.some(c => c.ordering === "listed"))
    compare("vehicleHandoverControl","车辆接续控制",configs.map(c => c.ordering === "listed" ? "工单接续与换向停车" : "逐站独立规划"));
  // Unrecognized controls cannot silently disappear from a scientific comparison.
  const known = new Set(["domain", "device", "speed", "margin", "dynamic", "mapId", "goals", "ordering", "layout", "operationProfile", "facility", "templateId", "arrivalTolerance_m"]);
  compare("otherConfig", "其他实验控制参数", configs.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !known.has(k)))));
  const results = runs.map((run) => run.result || {});
  const modelHashes = results
    .filter((_, i) => configs[i].domain === "barn" && configs[i].ordering === "learned")
    .map(r => typeof r.costModelHash === "string" ? r.costModelHash.toLowerCase() : null);
  compare("costModelHash", "BARN 学习排序模型指纹", modelHashes,
    v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v));
  compare("source", "执行来源", results.map((r) => r.source), (v) => v === "server-worker");
  compare("engine", "执行引擎", results.map((r) => r.engine), (v) => typeof v === "string" && !!v);
  compare("engineVersion", "引擎实现版本", results.map((r) => r.engineVersion), (v) => typeof v === "string" && !!v.trim());
  compare("step_s", "仿真步长", results.map((r) => r.step_s), (v) => finite(v) && v > 0);
  compare("schemaVersion", "结果格式版本", results.map((r) => r.schemaVersion), (v) => v !== undefined && v !== null);
  compare("metricVersion", "计算成本计量版本", analyses.map((a) => a.metricVersion));
  const worlds = results.map((r) => r.world || {});
  if (worlds.some(w => w.operations)) compare("operations", "有效作业规则", worlds.map(w => w.operations || null));
  compare("size", "有效场景尺度", worlds.map((w) => w.size), (v) => vector(v, 2) && v.every((n) => n > 0));
  compare("start", "有效起点", worlds.map((w) => w.start), (v) => vector(v, 3));
  const goals = worlds.map((w) => Array.isArray(w.goals) ? w.goals.map((g) => ({ id: g?.id, pos: g?.pos })) : null);
  compare("goals", "有效任务点及输入顺序", goals, (v) => Array.isArray(v) && v.length > 0 &&
    v.every((g) => typeof g.id === "string" && vector(g.pos, 3)) && new Set(v.map((g) => g.id)).size === v.length);
  if (worlds.some(w=>Array.isArray(w.goals) && w.goals.some(g=>g?.service_s!==undefined)))
    compare("stationService","各站作业时长",worlds.map(w=>Array.isArray(w.goals) ? w.goals.map(g=>[g?.id,g?.service_s ?? null]) : null));
  compare("workflow", "前置工序与工位动作", worlds.map(w => Array.isArray(w.goals) ? w.goals.map(g =>
    [g?.id, Array.isArray(g?.after) ? [...g.after].sort() : g?.after ?? [], g?.action ?? null]) : null));
  if (worlds.some((w) => w.geometryHash !== undefined))
    compare("geometryHash", "碰撞几何摘要", worlds.map((w) => w.geometryHash), (v) => typeof v === "string" && /^[a-f0-9]{64}$/i.test(v));
  else reasons.push("历史记录没有完整碰撞几何摘要，仅核对已存场景尺度、起点和任务点。");
  const comparable = runs.length >= 2 && differences.length === 0;
  const geometryRecorded = worlds.every((w) => typeof w.geometryHash === "string" && /^[a-f0-9]{64}$/i.test(w.geometryHash));
  const modernMetrics = analyses.every((a) => a.metricVersion === VERSION);
  if (!modernMetrics) reasons.push("旧计量版本未采用当前连续运动与作业规则计量；请用当前版本重跑后比较。");
  for (const analysis of analyses)
    if (!analysis.eligible) reasons.push(`${runs[analyses.indexOf(analysis)]?.name || analysis.id}：${analysis.label}，不参与性能排名。`);
  const ranked = comparable && geometryRecorded && modernMetrics && analyses.every((a) => a.eligible);
  const first = analyses[0];
  const rankings = ranked ? analyses.map((a) => ({ id: a.id, distance: a.metrics.distance,
    deltaMeters: a.metrics.distance - first.metrics.distance,
    deltaPercent: first.metrics.distance > 0 ? (a.metrics.distance - first.metrics.distance) / first.metrics.distance * 100 : null,
    rank: 1 + analyses.filter((b) => b.metrics.distance < a.metrics.distance - 1e-6).length,
  })).sort((a, b) => a.rank - b.rank) : [];
  const tradeoffs = ranked ? analyses.map((a) => ({ id: a.id,
    distanceDelta: a.metrics.distance - first.metrics.distance,
    planningDelta: a.metrics.planningMS - first.metrics.planningMS,
    expandedDelta: a.metrics.expanded - first.metrics.expanded,
  })) : [];
  const summary = ranked
    ? "条件一致且全部满足已建模约束；路程排名与计算成本分别报告。耗时仍受运行机器与负载影响。"
    : comparable ? "已存条件一致，但证据或任务完成条件不足；保留逐项数据，不作性能排名。"
      : "当前选择不能作为任务顺序算法的同条件比较；可查看差异并按相同配置重新运行。";
  return { comparable, differences, reasons, analyses, ranked, rankings,
    baselineId: first?.id ?? null, summary, tradeoffs };
}
