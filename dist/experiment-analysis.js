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
const VERSION = "candidate-accounting-v2";
const JOB_LABELS = { queued: "排队中", running: "计算中", failed: "执行异常", cancelled: "已取消", interrupted: "运行已中断" };

export function analyzeRun(run = {}) {
  const result = run.result || {}, raw = result.metrics || {}, config = run.config || result.config || {};
  const goals = result.world?.goals || config.goals;
  const goalIds = Array.isArray(goals) && goals.length && goals.every((g) => typeof g?.id === "string")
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
  if (raw.status !== "completed")
    return finish("incomplete", raw.status === "timeout" ? "任务超时" : raw.status === "blocked" ? "任务受阻" : "任务未完成",
      "warning", ["未完成全部任务；更短的部分轨迹不能视为路线改进。"]);
  if (!goalIds || new Set(goalIds).size !== goalIds.length)
    return finish("unknown", "任务集合不完整", "warning", ["缺少有效目标集合，无法核对是否完成全部任务。"]);
  if (completedGoals !== totalGoals)
    return finish("incomplete", "部分任务未完成", "warning", [`仅完成 ${completedGoals} / ${totalGoals} 个任务。`]);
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
  if ([metrics.distance, metrics.simTime, metrics.planningMS, metrics.expanded, metrics.collisions].some((v) => v === null || v < 0))
    return finish("unknown", "已完成 · 指标不完整", "warning", ["路程、时间或计算成本存在缺失/非法值；保留缺失值，不补零。"]);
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
  compare("dynamic", "移动障碍条件", configs.map((c) => c.dynamic), (v) => typeof v === "boolean");
  if (configs.some((c) => c.domain === "barn"))
    compare("mapId", "BARN 地图", configs.map((c) => c.mapId), (v) => Number.isInteger(v) && v >= 0);
  // Unrecognized controls cannot silently disappear from a scientific comparison.
  const known = new Set(["domain", "device", "speed", "margin", "dynamic", "mapId", "goals", "ordering"]);
  compare("otherConfig", "其他实验控制参数", configs.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !known.has(k)))));
  const results = runs.map((run) => run.result || {});
  compare("source", "执行来源", results.map((r) => r.source), (v) => v === "server-worker");
  compare("engine", "执行引擎", results.map((r) => r.engine), (v) => typeof v === "string" && !!v);
  if (results.some((r) => r.engineVersion !== undefined))
    compare("engineVersion", "引擎实现版本", results.map((r) => r.engineVersion), (v) => typeof v === "string" && !!v);
  compare("step_s", "仿真步长", results.map((r) => r.step_s), (v) => finite(v) && v > 0);
  compare("schemaVersion", "结果格式版本", results.map((r) => r.schemaVersion), (v) => v !== undefined && v !== null);
  compare("metricVersion", "计算成本计量版本", analyses.map((a) => a.metricVersion));
  const worlds = results.map((r) => r.world || {});
  compare("size", "有效场景尺度", worlds.map((w) => w.size), (v) => vector(v, 2) && v.every((n) => n > 0));
  compare("start", "有效起点", worlds.map((w) => w.start), (v) => vector(v, 3));
  const goals = worlds.map((w) => Array.isArray(w.goals) ? w.goals.map((g) => ({ id: g.id, pos: g.pos })) : null);
  compare("goals", "有效任务点及输入顺序", goals, (v) => Array.isArray(v) && v.length > 0 &&
    v.every((g) => typeof g.id === "string" && vector(g.pos, 3)) && new Set(v.map((g) => g.id)).size === v.length);
  if (worlds.some((w) => w.geometryHash !== undefined))
    compare("geometryHash", "碰撞几何摘要", worlds.map((w) => w.geometryHash), (v) => typeof v === "string" && /^[a-f0-9]{64}$/i.test(v));
  else reasons.push("历史记录没有完整碰撞几何摘要，仅核对已存场景尺度、起点和任务点。");
  const comparable = runs.length >= 2 && differences.length === 0;
  const geometryRecorded = worlds.every((w) => typeof w.geometryHash === "string" && /^[a-f0-9]{64}$/i.test(w.geometryHash));
  const modernMetrics = analyses.every((a) => a.metricVersion === VERSION);
  if (!modernMetrics) reasons.push("旧计量版本未完整累计候选搜索成本；请用当前版本重跑后比较效率。");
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
