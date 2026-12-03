/** Versioned, authored operating rules shared by the browser and worker.
 * These are synthetic policy constraints, not certified factory safety limits.
 */
export const OPERATIONS_VERSION = 'industrial-ops-v1';
export const OPERATION_PROFILES = {
  baseline: { name: '几何基线', description: '按场地几何通行，站点默认停留 0 秒，可在连续工单中设置。' },
  shift: { name: '日常作业', description: '交叉通道与交接区限速；到站完成规定的模拟作业时间。' },
  maintenance: { name: '局部检修', description: '保留作业规则，并封闭一段通道，验证绕行与可达性。' },
};

export function applyIndustrialOperations(world, profile = 'baseline') {
  if (!Object.hasOwn(OPERATION_PROFILES, profile)) throw Error('未知的工业工况');
  if (profile !== 'baseline' && (world.layout !== 'industrial-v1' || !['warehouse', 'factory'].includes(world.kind)))
    throw Error('作业工况仅适用于工业仓储与加工车间布局');
  // Reapplication is idempotent; physical equipment is never removed.
  world.obstacles = world.obstacles.filter(o => !o.operationalKeepout);
  delete world.operations;
  if (world.dynamic.route) delete world.dynamic.route.maxSpeed;
  if (profile === 'baseline') return world;
  if (world.dynamic.route) world.dynamic.route.maxSpeed = 1.1;
  const zone = (id, name, center, size, speedLimit) => ({ id, name, kind: 'speed', center, size, speedLimit });
  const zones = world.kind === 'warehouse' ? [
    zone('CROSSING', '中央人机交叉通道', [0, -1.5], [32, 2.4], 0.55),
    zone('RECEIVING', '到货复核慢行区', [-17, -3], [6, 9], 0.6),
    zone('HANDOFF', '出库交接慢行区', [17, 4], [6, 9], 0.5),
  ] : [
    zone('CROSSING', '加工线人机交叉通道', [0, -0.5], [36, 1.6], 0.55),
    zone('TRANSFER', '线边转运慢行区', [19.5, 0], [4, 22], 0.65),
    zone('INSPECTION', '检验准备慢行区', [0, 8.5], [32, 2.6], 0.5),
  ];
  if (profile === 'maintenance') {
    const closure = { id: 'MAINTENANCE', name: '检修通道 · 全高度禁入', kind: 'keepout',
      center: world.kind === 'warehouse' ? [3, -8] : [-8, 8.3],
      size: world.kind === 'warehouse' ? [2, 1.6] : [3.2, 2.2] };
    zones.push(closure);
    world.obstacles.push({ id: closure.id, name: closure.name, type: 'keepout', operationalKeepout: true,
      x: closure.center[0], z: closure.center[1], sx: closure.size[0], sz: closure.size[1], h: world.height });
  }
  world.operations = { version: OPERATIONS_VERSION, profile, zones,
    serviceSeconds: { T1: 4, T2: 6, T3: 5, T4: 4, T5: 2,
      ...Object.fromEntries(world.goals.filter(g=>g.service_s!==undefined).map(g=>[g.id,g.service_s])) },
    basis: '人工设定的米制研究工况；限速按设备参考点的地面投影、全高度生效；并非工业安全标准值。' };
  return world;
}

export function insideOperationZone(zone, position) {
  return Math.abs(position[0] - zone.center[0]) <= zone.size[0] / 2 + 1e-9 &&
    Math.abs(position[2] - zone.center[1]) <= zone.size[1] / 2 + 1e-9;
}

/** Exact slab entry fraction on the horizontal segment, including tangent contact. */
export function operationZoneEntry(zone, a, b) {
  let lo = 0, hi = 1;
  for (const [axis, j] of [[0, 0], [2, 1]]) {
    const d = b[axis] - a[axis], min = zone.center[j] - zone.size[j] / 2, max = zone.center[j] + zone.size[j] / 2;
    if (Math.abs(d) < 1e-12) { if (a[axis] < min || a[axis] > max) return null; }
    else {
      const t1 = (min - a[axis]) / d, t2 = (max - a[axis]) / d;
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      if (lo > hi + 1e-12) return null;
    }
  }
  return lo <= 1 && hi >= 0 ? Math.max(0, lo) : null;
}

export function speedLimitAt(world, position) {
  let speed = Infinity;
  for (const zone of world.operations?.zones || [])
    if (zone.kind === 'speed' && insideOperationZone(zone, position)) speed = Math.min(speed, zone.speedLimit);
  return speed;
}
export function speedLimitAlong(world, a, b) {
  let speed = Infinity;
  for (const zone of world.operations?.zones || [])
    if (zone.kind === 'speed' && operationZoneEntry(zone, a, b) !== null) speed = Math.min(speed, zone.speedLimit);
  return speed;
}
export function serviceTimeFor(world, goalId) { const schedule=world.operations?.serviceSeconds;
  if (schedule && Object.hasOwn(schedule,goalId)) return schedule[goalId];
  return world.goals?.find(g=>g.id===goalId)?.service_s ?? 0; }

export function operationalSummary(world) {
  const zones = world.operations?.zones || [];
  return { profile: world.operations?.profile || 'baseline',
    physicalObstacles: world.obstacles.filter(o => !o.operationalKeepout).length,
    speedZones: zones.filter(z => z.kind === 'speed').length,
    keepoutZones: zones.filter(z => z.kind === 'keepout').length,
    serviceSeconds: world.goals.reduce((total, goal) => total + serviceTimeFor(world, goal.id), 0),
    floorArea: world.size[0] * world.size[1] };
}
