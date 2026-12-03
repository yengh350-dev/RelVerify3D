// The operator supplies a bound on the norm of the relative position error.
// The triangle inequality makes [max(0,d-u), d+u] the tight radial interval.
const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

export function assessStations(result, tolerance_mm, uncertainty_mm = 0) {
  if (!Number.isFinite(tolerance_mm) || tolerance_mm <= 0)
    throw new RangeError("验收半径必须为正数，单位为毫米。");
  if (!Number.isFinite(uncertainty_mm) || uncertainty_mm < 0)
    throw new RangeError("位置误差上界必须是非负有限数，单位为毫米。");

  const savedGoals = result?.world?.goals;
  const goals = Array.isArray(savedGoals) ? savedGoals.filter(g => g && typeof g.id === "string") : [];
  const observed = Array.isArray(result?.stationObservations) ? result.stationObservations : null;
  const samples = new Map();
  for (const e of observed || []) {
    if (!e || typeof e.goalId !== "string") continue;
    if (!samples.has(e.goalId)) samples.set(e.goalId, []);
    samples.get(e.goalId).push(e);
  }
  const seenIds = new Set(), rows = [];
  const phase = result?.config?.device === "arm" ? "tool-hold" : "station-arrival";
  for (const goal of goals) {
    const evidence = samples.get(goal.id) || [];
    const row = {id:goal.id, name:goal.name || goal.id, target_m:goal.pos, time_s:null, position_m:null,
      offset_mm:null, error_mm:null, lower_mm:null, upper_mm:null, status:"missing"};
    if (!seenIds.has(goal.id) && point(goal.pos) && evidence.length === 1) {
      const e = evidence[0];
      if (point(e.position_m) && Number.isFinite(e.time_s) && e.time_s >= 0 && e.phase === phase) {
        const offset = e.position_m.map((v,i) => (v-goal.pos[i])*1000);
        const error = Math.hypot(...offset);
        const upper = error + uncertainty_mm;
        if (Number.isFinite(upper)) {
          row.time_s = e.time_s;
          row.position_m = e.position_m;
          row.offset_mm = offset;
          row.error_mm = error;
          row.lower_mm = Math.max(0, error - uncertainty_mm);
          row.upper_mm = upper;
          row.status = upper <= tolerance_mm ? "within" : row.lower_mm > tolerance_mm ? "outside" : "indeterminate";
        }
      }
    }
    seenIds.add(goal.id);
    rows.push(row);
  }

  const measured = rows.filter(r => r.error_mm !== null);
  const inconsistent = (Array.isArray(savedGoals) && savedGoals.length !== goals.length) || seenIds.size !== goals.length || [...samples.keys()].some(id => !seenIds.has(id));
  const outsideCount = measured.filter(r => r.status === "outside").length;
  const indeterminateCount = measured.filter(r => r.status === "indeterminate").length;
  const missingCount = rows.length - measured.length;
  let status = "within";
  if (!observed) status = "unavailable";
  else if (inconsistent) status = "inconsistent";
  else if (outsideCount) status = "outside";
  else if (!measured.length || missingCount) status = "partial";
  else if (indeterminateCount) status = "indeterminate";

  return {schema: uncertainty_mm === 0 ? "relverify3d.station-accuracy.v1" : "relverify3d.station-accuracy.v2",
    phase, tolerance_mm, uncertainty_mm, uncertaintyModel:"bounded-relative-position-l2", rows,
    measuredCount:measured.length, totalCount:goals.length, outsideCount, indeterminateCount, missingCount,
    withinCount:measured.length - indeterminateCount - outsideCount,
    max_mm:measured.length ? Math.max(...measured.map(r => r.error_mm)) : null,
    rms_mm:measured.length ? Math.hypot(...measured.map(r => r.error_mm))/Math.sqrt(measured.length) : null,
    status};
}
