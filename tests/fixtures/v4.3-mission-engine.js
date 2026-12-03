/** CPU-only, metric kinematic simulation. Renderer never chooses the physics step. */
import { operationZoneEntry, speedLimitAt, speedLimitAlong, serviceTimeFor } from './industrial-operations.js';
export const METRIC_VERSION = "continuous-operations-v3";
export const DEVICES = {
  robot: {
    name: "移动机器人",
    radius: 0.34,
    height: 0.62,
    maxSpeed: 1.2,
    accel: 0.8,
    turnRate: 1.8,
  },
  car: {
    name: "园区无人车",
    radius: 1.6,
    height: 1.75,
    maxSpeed: 3,
    accel: 1.1,
    wheelbase: 1.8,
    maxSteer: 0.58,
  },
  drone: {
    name: "巡检无人机",
    radius: 0.82,
    height: 0.22,
    maxSpeed: 3.2,
    accel: 1.4,
  },
  arm: {
    name: "四轴机械臂",
    radius: 0.08,
    height: 2,
    maxSpeed: 0.45,
    accel: 0.6,
  },
};
export const DOMAINS = {
  warehouse: {
    name: "仓储物流",
    area: "24 × 18 m",
    device: "robot",
    task: "货位复核与交接",
    devices: ["robot", "drone"],
  },
  campus: {
    name: "园区配送",
    area: "80 × 60 m",
    device: "car",
    task: "跨楼宇配送与巡查",
    devices: ["car", "robot", "drone"],
  },
  solar: {
    name: "能源设施",
    area: "48 × 36 m",
    device: "drone",
    task: "光伏阵列与塔架巡检",
    devices: ["drone", "robot"],
  },
  factory: {
    name: "工业生产",
    area: "30 × 22 m",
    device: "robot",
    task: "设备点检与物料转运",
    devices: ["robot", "drone"],
  },
  workcell: {
    name: "精密工位",
    area: "6 × 5 m",
    device: "arm",
    task: "零件取放与运动学验证",
    devices: ["arm"],
  },
  barn: {
    name: "BARN 导航",
    area: "4.5 × 9.6 m",
    device: "robot",
    task: "公开地图上的窄通道导航",
    devices: ["robot"],
  },
};
export const norm = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
export function makeWorld(
  kind = "warehouse",
  device = DOMAINS[kind]?.device,
  barn = null,
  layout = "legacy",
) {
  if (!['legacy', 'industrial-v1'].includes(layout))
    throw new Error('未知的场景布局版本');
  if (layout === 'industrial-v1' && !['warehouse', 'factory'].includes(kind))
    throw new Error('工业作业布局仅适用于仓储物流和工业生产');
  const w = {
    kind,
    layout,
    name: DOMAINS[kind].name,
    device,
    size: [24, 18],
    height: 14,
    obstacles: [],
    goals: [],
    start: [-10, 0.35, -7],
    source: "程序生成的米制合成场景",
    dynamic: { enabled: true, pos: [0, 0.5, 0], radius: 0.55 },
    gridResolution: 0.4,
  };
  const box = (id, x, z, sx, sz, h, type = "rack") =>
    w.obstacles.push({ id, x, z, sx, sz, h, type });
  const goals = (p) =>
    (w.goals = p.map((pos, i) => ({
      id: "T" + (i + 1),
      name: ({
        warehouse: ["入库交接点", "B 区货位复核", "出库检查点"],
        campus: ["西门交接点", "中央交接站", "东侧巡查点"],
        solar: ["阵列巡检点", "塔架巡检点", "东侧阵列"],
        factory: ["设备点检站", "物料交接站", "出库检查点"],
      }[kind] || ["交接点 A", "货位 B", "复核点 C"])[i],
      pos,
    })));
  if (kind === "warehouse") {
    for (const x of [-7, -2, 3, 8])
      for (const z of [-3.3, 3.3])
        box("货架 " + x + ":" + z, x, z, 1.8, 4, 3.2);
    goals([
      [-9, 0.35, 1],
      [-5, 0.35, 7],
      [9, 0.35, 7],
    ]);
  }
  if (kind === "campus") {
    w.size = [80, 60];
    w.dynamic.enabled = false;
    w.start = [-32, 0.8, -24];
    w.gridResolution = 1;
    box("研发楼", -19, -5, 17, 22, 12, "building");
    box("物流中心", 8, -8, 18, 18, 8, "building");
    box("实验楼", 24, 10, 13, 14, 10, "building");
    goals([
      [-30, 0.8, 22],
      [0, 0.8, 22],
      [31, 0.8, -24],
    ]);
    w.dynamic.radius = 1.1;
  }
  if (kind === "solar") {
    w.size = [48, 36];
    w.start = [-21, 2, -15];
    w.gridResolution = 1;
    for (const x of [-14, -5, 4, 13])
      for (const z of [-7, 2, 11])
        box("光伏阵列 " + x + ":" + z, x, z, 6, 3, 1.3, "solar");
    box("巡检塔", 17, -10, 3, 3, 10, "tower");
    goals([
      [-14, 4, 2],
      [17, 11, -10],
      [12, 4, 11],
    ]);
  }
  if (kind === "factory") {
    w.size = [30, 22];
    w.start = [-12, 0.35, -8];
    for (const x of [-8, -1, 6])
      box("加工设备 " + x, x, 0, 4, 7, 3.8, "machine");
    box("物料区", 10, 6, 3, 4, 2, "rack");
    goals([
      [-11, 0.35, 8],
      [3, 0.35, 8],
      [11, 0.35, -7],
    ]);
  }
  if (kind === "workcell") {
    w.size = [6, 5];
    w.start = [0, 0.8, 0];
    w.dynamic.enabled = false;
    w.gridResolution = 0.1;
    goals([
      [1.1, 0.92, 0.45],
      [-0.85, 0.95, 0.7],
      [0.8, 1.12, -0.65],
    ]);
    w.goals.forEach((g, i) => (g.name = ["取件位", "装配位", "检验位"][i]));
  }
  if (kind === "barn" && barn) {
    w.size = [barn.width * barn.resolution, barn.height * barn.resolution];
    w.height = 3;
    w.gridResolution = 0.15;
    w.barn = barn;
    w.source = `BARN 原始 Gazebo 地图 ${barn.id} 的占据投影 · MIT`;
    for (const [x, z, r] of barn.cylinders)
      w.obstacles.push({
        id: "障碍",
        x: x - w.size[0] / 2,
        z: z - w.size[1] / 2,
        sx: 2 * r,
        sz: 2 * r,
        h: 1,
        type: "cylinder",
      });
    w.dynamic.enabled = false;
    w.start = [0, 0.25, -3.7];
    goals([
      [0, 0.25, 3.7],
      [-1, 0.25, 2.5],
      [1, 0.25, -2.8],
    ]);
  }
  if (layout === 'industrial-v1') {
    // A separate geometry version keeps saved legacy experiments reproducible.
    // Zones describe floor markings; only obstacles participate in collision checks.
    w.obstacles = [];
    w.source = 'industrial-v1 参数化工业作业布局 · 已知米制几何 / 非实地测绘';
    w.dynamic.radius = 0.42;
    w.dynamic.height = 1.8;
    // The 3D grid spans a full industrial hall; use a coarser search lattice
    // while retaining exact segment/envelope checks and metric goal positions.
    w.gridResolution = device === 'drone' ? 0.8 : 0.4;
    const task = (id, name, x, z) => ({ id, name, pos: [x, 0.35, z] });
    const zone = (id, name, x, z, sx, sz) => ({ id, name, center: [x, z], size: [sx, sz] });
    if (kind === 'warehouse') {
      w.size = [42, 30];
      w.height = 7.2;
      w.start = [-18, 0.35, -12];
      for (let aisle = 0; aisle < 5; aisle++)
        for (let bay = 0; bay < 2; bay++)
          box(`R${aisle + 1}-${bay + 1} · 高位货架`, -12 + aisle * 6, -6 + bay * 9, 2.4, 6, 5.4, 'rack');
      box('P01 · 入库暂存托盘', -18, 7, 2.2, 2.4, 1.5, 'pallet');
      box('P02 · 入库待检托盘', -18, 11, 2.2, 2.4, 1.8, 'pallet');
      box('P03 · 出库集货托盘', 18, 11, 2.2, 2.4, 1.5, 'pallet');
      box('P04 · 周转物料托盘', -3, -12, 3, 2, 1.6, 'pallet');
      box('PK01 · 包装复核工位', -12, 11, 3.6, 2.4, 2.1, 'packing');
      box('PK02 · 标签与质检工位', 1, 11, 3.6, 2.4, 2.1, 'packing');
      box('CV01 · 入库输送线', 9, -11, 8, 1.6, 1.1, 'conveyor');
      box('CH01 · 充电与电控柜', 18, -6, 1.8, 2.4, 1.9, 'cabinet');
      w.goals = [
        task('T1', '入库交接 / 到货复核', -17, -3),
        task('T2', 'A2 巷道 / 货位复核', -9, 4),
        task('T3', 'B3 巷道 / 库存盘点', 3, -6),
        task('T4', '出库缓冲 / 交接', 17, 5),
        task('T5', '充电等待 / 返回', 17, -11),
      ];
      w.zones = [
        zone('INBOUND', '到货与待检区', -17, 6, 6, 14),
        zone('STORAGE', '高位存储区', 0, -1.5, 29, 16),
        zone('PACKING', '包装与质量复核', -4, 11, 23, 5),
        zone('OUTBOUND', '出库交接区', 17.5, 7, 5, 12),
        zone('SERVICE', '输送与设备服务区', 10, -11.5, 19, 4),
      ];
      w.dynamic.route = { center: [0, -1.5], span: 10.9 };
    } else {
      w.size = [44, 32];
      w.height = 8;
      w.start = [-19, 0.35, -13];
      for (let line = 0; line < 3; line++)
        for (let station = 0; station < 2; station++)
          box(`MC${line + 1}${station + 1} · 加工单元`, -13 + line * 10, -5 + station * 9, 6, 6, 3.8, 'machine');
      box('CV01 · 线边物流输送', 16.5, 0, 2.6, 18, 1.2, 'conveyor');
      box('R01 · 工装与原料架', -19, 5, 2.4, 5, 4.8, 'rack');
      box('R02 · 检修备件架', -19, -5, 2.4, 5, 4.8, 'rack');
      box('PK01 · 工装准备台', -11, 11, 4, 2.4, 2.1, 'packing');
      box('PK02 · 中间检验台', 0, 11, 4, 2.4, 2.1, 'packing');
      box('PK03 · 终检与装配台', 10, 11, 4, 2.4, 2.1, 'packing');
      box('QC01 · 成品计量站', 18.5, 11.5, 3.4, 4, 2.8, 'machine');
      box('EC01 · 配电控制柜', -12, -12.5, 3, 2, 2.3, 'cabinet');
      box('P01 · 生产物料暂存', -2, -12.5, 3.2, 2.4, 1.6, 'pallet');
      box('P02 · 出线缓存托盘', 9, -12.5, 3.2, 2.4, 1.6, 'pallet');
      w.goals = [
        task('T1', '线边料架 / 补给交接', -18, 10.5),
        task('T2', '设备间通道 / 工装巡检', -8, 4),
        task('T3', '加工二线 / 设备点检', 2, -5),
        task('T4', '物流主线 / 出线巡检', 19.5, 3),
        task('T5', '成品转运 / 缓冲交接', 18, -12.5),
      ];
      w.zones = [
        zone('STOCK', '线边原料与备件', -19, 1, 4, 18),
        zone('MACHINING', '双排加工单元', -3, -0.5, 29, 17),
        zone('QC', '检验与工装准备区', 1, 11.5, 32, 5),
        zone('TRANSFER', '输送与转运主线', 18.5, 0, 6, 19),
        zone('DISPATCH', '物料缓存与交接区', 4, -12.5, 30, 4),
      ];
      w.dynamic.route = { center: [0, -0.5], span: 11.4 };
    }
  }
  if (device === "drone") {
    w.start[1] = Math.max(2, w.start[1]);
    w.goals.forEach((g) => (g.pos[1] = Math.max(3, g.pos[1])));
  }
  if (device === "robot" && kind === "solar") {
    w.start[1] = 0.35;
    w.goals = [
      { id: "T1", name: "阵列过道", pos: [-10, 0.35, 6] },
      { id: "T2", name: "塔架底部", pos: [19, 0.35, -10] },
      { id: "T3", name: "出入口", pos: [20, 0.35, 15] },
    ];
  }
  w.device = device;
  return w;
}
export class MinHeap {
  constructor() {
    this.a = [];
  }
  push(o) {
    const a = this.a;
    a.push(o);
    let i = a.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p].f <= o.f) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = o;
  }
  pop() {
    const a = this.a,
      r = a[0],
      v = a.pop();
    if (a.length) {
      let i = 0;
      while (i * 2 + 1 < a.length) {
        let c = i * 2 + 1;
        if (c + 1 < a.length && a[c + 1].f < a[c].f) c++;
        if (a[c].f >= v.f) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = v;
    }
    return r;
  }
  get length() {
    return this.a.length;
  }
}
export function dynamicAt(w, t) {
  if (w.dynamic.route) {
    const { center, span, maxSpeed } = w.dynamic.route;
    const rate = Number.isFinite(maxSpeed) && span > 0 ? maxSpeed / span : 0.32;
    return [center[0] + Math.sin(t * rate) * span, w.dynamic.radius, center[1]];
  }
  const span = w.size[0] * 0.26;
  const z = { warehouse: 7, factory: 8, campus: 22, solar: 15 }[w.kind] ?? 0;
  return [Math.sin(t * 0.32) * span, w.dynamic.radius, z];
}
export function clearance(
  w,
  p,
  device = w.device,
  time = 0,
  includeDynamic = true,
) {
  const spec = DEVICES[device],
    r = device === "robot" && w.kind === "barn" ? 0.14 : spec.radius;
  let d =
    Math.min(w.size[0] / 2 - Math.abs(p[0]), w.size[1] / 2 - Math.abs(p[2])) -
    r;
  if (device === "drone") d = Math.min(d, p[1] - r, w.height - p[1] - r);
  for (const o of w.obstacles) {
    const dx = Math.max(Math.abs(p[0] - o.x) - o.sx / 2, 0),
      dz = Math.max(Math.abs(p[2] - o.z) - o.sz / 2, 0),
      dy = device === "drone" ? Math.max(p[1] - o.h, -p[1], 0) : 0;
    d = Math.min(d, Math.hypot(dx, dz, dy) - r);
  }
  if (includeDynamic && w.dynamic.enabled) {
    const q = dynamicAt(w, time),
      dy = device === "drone" ? Math.max(p[1] - (w.dynamic.height ?? w.dynamic.radius * 2), 0) : 0;
    d = Math.min(
      d,
      Math.hypot(p[0] - q[0], p[2] - q[2], dy) - r - w.dynamic.radius,
    );
  }
  return d;
}
// Exact squared distance from a segment to an axis-aligned box. Between slab
// crossings the active coordinates are fixed, so distance is a quadratic in t.
function segmentBoxDistance2(a, b, lo, hi) {
  const delta = b.map((v, i) => v - a[i]),
    cuts = [0, 1];
  for (let i = 0; i < a.length; i++)
    if (Math.abs(delta[i]) > 1e-12)
      for (const edge of [lo[i], hi[i]]) {
        const t = (edge - a[i]) / delta[i];
        if (t > 0 && t < 1) cuts.push(t);
      }
  cuts.sort((x, y) => x - y);
  let best = Infinity;
  const value = (t) =>
    a.reduce((sum, v, i) => {
      const q = v + delta[i] * t,
        d = Math.max(lo[i] - q, q - hi[i], 0);
      return sum + d * d;
    }, 0);
  for (let j = 1; j < cuts.length; j++) {
    const l = cuts[j - 1],
      h = cuts[j],
      mid = (l + h) / 2;
    let aa = 0,
      ab = 0;
    for (let i = 0; i < a.length; i++) {
      const q = a[i] + delta[i] * mid,
        edge = q < lo[i] ? lo[i] : q > hi[i] ? hi[i] : null;
      if (edge !== null) {
        aa += delta[i] * delta[i];
        ab += delta[i] * (a[i] - edge);
      }
    }
    const t = aa ? clamp(-ab / aa, l, h) : l;
    best = Math.min(best, value(l), value(h), value(t));
  }
  return best;
}
export function segmentSafe(
  w,
  a,
  b,
  device = w.device,
  time = 0,
  margin = 0.12,
  dynamic = true,
) {
  const drone = device === "drone",
    r = device === "robot" && w.kind === "barn" ? 0.14 : DEVICES[device].radius,
    aa = drone ? a : [a[0], a[2]],
    bb = drone ? b : [b[0], b[2]],
    limit = (r + margin) ** 2;
  // A straight segment remains inside a convex world if both endpoints do.
  // Obstacle distances below already include endpoints: do not scan them twice.
  for (const p of [a, b]) {
    if (Math.min(w.size[0] / 2 - Math.abs(p[0]), w.size[1] / 2 - Math.abs(p[2])) < r + margin)
      return false;
    if (drone && Math.min(p[1], w.height - p[1]) < r + margin) return false;
  }
  for (const o of w.obstacles) {
    // Broad phase rejects separated expanded AABBs before exact corner checks.
    // It has no mutable cache, so edited geometry is immediately respected.
    if (Math.max(a[0], b[0]) < o.x - o.sx / 2 - r - margin ||
        Math.min(a[0], b[0]) > o.x + o.sx / 2 + r + margin ||
        Math.max(a[2], b[2]) < o.z - o.sz / 2 - r - margin ||
        Math.min(a[2], b[2]) > o.z + o.sz / 2 + r + margin ||
        (drone && Math.min(a[1], b[1]) > o.h + r + margin)) continue;
    const lo = drone
        ? [o.x - o.sx / 2, 0, o.z - o.sz / 2]
        : [o.x - o.sx / 2, o.z - o.sz / 2],
      hi = drone
        ? [o.x + o.sx / 2, o.h, o.z + o.sz / 2]
        : [o.x + o.sx / 2, o.z + o.sz / 2];
    if (segmentBoxDistance2(aa, bb, lo, hi) < limit - 1e-12) return false;
  }
  if (dynamic && w.dynamic.enabled) {
    const q = dynamicAt(w, time),
      lo = drone ? [q[0], 0, q[2]] : [q[0], q[2]],
      hi = drone ? [q[0], w.dynamic.height ?? w.dynamic.radius * 2, q[2]] : lo;
    if (
      segmentBoxDistance2(aa, bb, lo, hi) <
      (r + margin + w.dynamic.radius) ** 2 - 1e-12
    )
      return false;
  }
  return true;
}

/** Lower bound on clearance to the moving, vertical actor capsule over an interval.
 * Relative motion is checked continuously, not only at the sampled endpoints.
 * Sinusoidal actor/chord error is bounded by maxAcceleration * interval² / 8.
 * Device motion is a segment; callers bound arc/chord deviation separately.
 */
export function dynamicSweepClearance(w, a, b, device, startTime, duration) {
  if (!w.dynamic.enabled) return Infinity;
  const r = device === "robot" && w.kind === "barn" ? 0.14 : DEVICES[device].radius;
  const span = w.dynamic.route?.span ?? w.size[0] * 0.26;
  const rate = Number.isFinite(w.dynamic.route?.maxSpeed) && span > 0
    ? w.dynamic.route.maxSpeed / span : 0.32;
  const count = Math.max(1, Math.ceil(Math.abs(duration) / 0.1));
  const interval = duration / count;
  const errorBound = Math.abs(span) * rate * rate * interval * interval / 8;
  const height = w.dynamic.height ?? w.dynamic.radius * 2;
  let best = Infinity;
  for (let i = 0; i < count; i++) {
    const relative = (u) => {
      const q = dynamicAt(w, startTime + duration * u);
      return device === 'drone'
        ? [a[0] + (b[0] - a[0]) * u - q[0], a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u - q[2]]
        : [a[0] + (b[0] - a[0]) * u - q[0], a[2] + (b[2] - a[2]) * u - q[2]];
    };
    const lo = device === 'drone' ? [0, 0, 0] : [0, 0];
    const hi = device === 'drone' ? [0, height, 0] : lo;
    best = Math.min(best, Math.sqrt(segmentBoxDistance2(relative(i / count), relative((i + 1) / count), lo, hi)) - r - w.dynamic.radius - errorBound);
  }
  return best;
}

export function sweptSegmentSafe(w, a, b, device = w.device, startTime = 0, duration = 0.05, margin = 0.12, arcDeviation = 0) {
  return segmentSafe(w, a, b, device, startTime, margin + arcDeviation, false) &&
    dynamicSweepClearance(w, a, b, device, startTime, duration) >= margin + arcDeviation - 1e-12;
}

/** Analytic segment clearance to all static proxies plus conservative actor sweep. */
export function sweptClearance(w, a, b, device = w.device, startTime = 0, duration = 0.05, arcDeviation = 0) {
  const drone = device === 'drone';
  const r = device === 'robot' && w.kind === 'barn' ? 0.14 : DEVICES[device].radius;
  let best = Math.min(clearance(w, a, device, startTime, false), clearance(w, b, device, startTime + duration, false));
  const aa = drone ? a : [a[0], a[2]], bb = drone ? b : [b[0], b[2]];
  for (const o of w.obstacles) {
    const lo = drone ? [o.x - o.sx / 2, 0, o.z - o.sz / 2] : [o.x - o.sx / 2, o.z - o.sz / 2];
    const hi = drone ? [o.x + o.sx / 2, o.h, o.z + o.sz / 2] : [o.x + o.sx / 2, o.z + o.sz / 2];
    best = Math.min(best, Math.sqrt(segmentBoxDistance2(aa, bb, lo, hi)) - r);
  }
  return Math.min(best, dynamicSweepClearance(w, a, b, device, startTime, duration)) - arcDeviation;
}

/** Backward braking envelope along the remaining polyline to each speed zone.
 * Zone speeds apply to the device reference point, as specified by operations.
 */
export function brakingSpeedLimit(w, position, route, acceleration, reactionStep = 0.05) {
  const zones = (w.operations?.zones || []).filter(z => z.kind === 'speed');
  if (!zones.length) return Infinity;
  let cap = speedLimitAt(w, position), travelled = 0, previous = position;
  for (const next of route) {
    const length = norm(previous, next);
    for (const zone of zones) {
      const entry = operationZoneEntry(zone, previous, next);
      if (entry === null) continue;
      const distance = Math.max(0, travelled + entry * length);
      // Include one control interval of travel in the continuous braking budget.
      const at = acceleration * reactionStep;
      cap = Math.min(cap, Math.max(zone.speedLimit, Math.sqrt(at * at + zone.speedLimit ** 2 + 2 * acceleration * distance) - at));
    }
    travelled += length;
    previous = next;
  }
  // Inside a zone cap should equal its posted limit, not needlessly brake below it.
  return Math.max(Math.min(cap, speedLimitAt(w, position)), 0);
}

/** Admissible obstacle-free lattice distance for 8/26-connected A*. */
export function gridHeuristic(a, b, resolution = 1) {
  const [large, middle, small] = a.map((v, i) => Math.abs(v - b[i])).sort((x, y) => y - x);
  return resolution * (large - middle + Math.SQRT2 * (middle - small) + Math.sqrt(3) * small);
}
export function nearestFree(w, p, device = w.device, margin = 0.12) {
  if (clearance(w, p, device, 0, false) >= margin) return p.slice();
  for (let ring = 1; ring <= 25; ring++) {
    const n = ring * 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        q = [
          p[0] + Math.cos(a) * ring * w.gridResolution,
          p[1],
          p[2] + Math.sin(a) * ring * w.gridResolution,
        ];
      if (clearance(w, q, device, 0, false) >= margin) return q;
    }
  }
  throw Error(
    "附近没有满足设备尺寸和间距的自由位置；请换任务点或减小安全间距。",
  );
}
export function planPath(
  w,
  start,
  goal,
  {
    device = w.device,
    margin = 0.12,
    time = 0,
    dynamic = true,
    shortcut = true,
    heuristic = w.operations ? "grid" : "euclidean",
  } = {},
) {
  const t0 = performance.now(),
    drone = device === "drone",
    res = w.gridResolution,
    ny = drone ? Math.floor((w.height - 1) / res) : 1,
    nx = Math.floor(w.size[0] / res),
    nz = Math.floor(w.size[1] / res),
    base = drone ? 0.6 : goal[1];
  const cell = (p) => [
    clamp(Math.round((p[0] + w.size[0] / 2) / res - 0.5), 0, nx - 1),
    drone ? clamp(Math.round((p[1] - base) / res), 0, ny - 1) : 0,
    clamp(Math.round((p[2] + w.size[1] / 2) / res - 0.5), 0, nz - 1),
  ];
  const point = (c) => [
    (c[0] + 0.5) * res - w.size[0] / 2,
    base + c[1] * res,
    (c[2] + 0.5) * res - w.size[1] / 2,
  ];
  const id = (c) => (c[1] * nz + c[2]) * nx + c[0],
    decode = (k) => [
      k % nx,
      Math.floor(k / (nx * nz)),
      Math.floor(k / nx) % nz,
    ];
  if (
    !segmentSafe(w, start, start, device, time, margin, dynamic) ||
    !segmentSafe(w, goal, goal, device, time, margin, dynamic)
  )
    return {
      ok: false,
      error: "起点或任务点被障碍覆盖，或不满足安全间距。",
      expanded: 0,
      ms: performance.now() - t0,
    };
  if (shortcut && segmentSafe(w, start, goal, device, time, margin, dynamic))
    return {
      ok: true,
      path: [start.slice(), goal.slice()],
      raw: [start.slice(), goal.slice()],
      length: norm(start, goal),
      gridLength: norm(start, goal),
      expanded: 0,
      ms: performance.now() - t0,
    };
  const cached = new Map(),
    free = (c) => {
      const k = id(c);
      if (!cached.has(k))
        cached.set(k, clearance(w, point(c), device, time, dynamic) >= margin);
      return cached.get(k);
    };
  const anchor = (p) => {
    const c = cell(p),
      candidates = [];
    for (let x = -2; x <= 2; x++)
      for (let y = drone ? -2 : 0; y <= (drone ? 2 : 0); y++)
        for (let z = -2; z <= 2; z++) {
          const q = [c[0] + x, c[1] + y, c[2] + z];
          if (
            q[0] >= 0 &&
            q[0] < nx &&
            q[1] >= 0 &&
            q[1] < ny &&
            q[2] >= 0 &&
            q[2] < nz
          )
            candidates.push(q);
        }
    candidates.sort((a, b) => norm(point(a), p) - norm(point(b), p));
    return candidates.find(
      (q) =>
        free(q) && segmentSafe(w, p, point(q), device, time, margin, dynamic),
    );
  };
  const s = anchor(start),
    g = anchor(goal);
  if (!s || !g)
    return {
      ok: false,
      error: "坐标周围缺少可安全连接的自由栅格；请降低栅格分辨率或调整坐标。",
      expanded: 0,
      ms: performance.now() - t0,
    };
  const sid = id(s),
    gid = id(g),
    heap = new MinHeap(),
    cost = new Map([[sid, 0]]),
    parent = new Map(),
    closed = new Set();
  const dirs = [];
  for (let x = -1; x <= 1; x++)
    for (let y = drone ? -1 : 0; y <= (drone ? 1 : 0); y++)
      for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push([x, y, z]);
  const estimate = (c) => heuristic === 'euclidean'
    ? norm(point(c), point(g)) : gridHeuristic(c, g, res);
  heap.push({ k: sid, f: estimate(s) });
  let expanded = 0;
  while (heap.length && expanded < 85000) {
    const { k } = heap.pop();
    if (closed.has(k)) continue;
    closed.add(k);
    expanded++;
    if (k === gid) {
      let k2 = k,
        raw = [];
      while (k2 !== undefined) {
        raw.push(point(decode(k2)));
        k2 = parent.get(k2);
      }
      raw.reverse();
      raw = [start.slice(), ...raw, goal.slice()].filter(
        (p, i, a) => !i || norm(p, a[i - 1]) > 1e-8,
      );
      if (
        !raw.every(
          (p, i) =>
            !i || segmentSafe(w, raw[i - 1], p, device, time, margin, dynamic),
        )
      )
        return {
          ok: false,
          error: "起终点连接未通过碰撞检查。",
          expanded,
          ms: performance.now() - t0,
        };
      let path = raw;
      if (shortcut) {
        path = [raw[0]];
        let a = 0;
        while (a < raw.length - 1) {
          let b = raw.length - 1;
          while (
            b > a + 1 &&
            !segmentSafe(w, raw[a], raw[b], device, time, margin, dynamic)
          )
            b--;
          path.push(raw[b]);
          a = b;
        }
      }
      return {
        ok: true,
        path,
        raw,
        length: path.reduce(
          (sum, p, i) => sum + (i ? norm(p, path[i - 1]) : 0),
          0,
        ),
        gridLength: cost.get(gid),
        expanded,
        ms: performance.now() - t0,
      };
    }
    const c = decode(k);
    for (const d of dirs) {
      const n = c.map((v, i) => v + d[i]);
      if (
        n[0] < 0 ||
        n[0] >= nx ||
        n[1] < 0 ||
        n[1] >= ny ||
        n[2] < 0 ||
        n[2] >= nz ||
        !free(n)
      )
        continue;
      // Every crossed axis-aligned adjacent voxel must be free; no diagonal corner cuts.
      let valid = true;
      for (let i = 0; i < 3; i++)
        if (d[i]) {
          const q = c.slice();
          q[i] += d[i];
          if (!free(q)) {
            valid = false;
            break;
          }
        }
      if (
        !valid ||
        !segmentSafe(w, point(c), point(n), device, time, margin, dynamic)
      )
        continue;
      const nk = id(n),
        v = cost.get(k) + Math.hypot(...d) * res;
      if (v < (cost.get(nk) ?? Infinity)) {
        cost.set(nk, v);
        parent.set(nk, k);
        heap.push({ k: nk, f: v + estimate(n) });
      }
    }
  }
  return {
    ok: false,
    error:
      expanded >= 85000
        ? "达到搜索上限；请降低地图分辨率或减少障碍。"
        : "没有满足设备包络的可达路径。",
    expanded,
    ms: performance.now() - t0,
  };
}
export function unicycle(p, h, v, omega, dt) {
  const a = h + omega * dt;
  return {
    pos:
      Math.abs(omega) < 1e-8
        ? [p[0] + v * Math.cos(h) * dt, p[1], p[2] + v * Math.sin(h) * dt]
        : [
            p[0] + (v / omega) * (Math.sin(a) - Math.sin(h)),
            p[1],
            p[2] + (v / omega) * (Math.cos(h) - Math.cos(a)),
          ],
    heading: wrap(a),
  };
}
/** Dynamic-window local control with acceleration-bounded velocity and known actor prediction. */
export function dynamicWindow(
  w,
  p,
  h,
  velocity,
  goal,
  time,
  dt,
  { margin = 0.12, speedScale = 1, speedCap = Infinity } = {},
) {
  const spec = DEVICES.robot,
    desired = Math.min(
      spec.maxSpeed * speedScale,
      speedCap,
      Math.sqrt(2 * spec.accel * Math.max(0, norm(p, goal) - 0.1)),
    ),
    lo = Math.max(-0.5, velocity - spec.accel * dt),
    hi = Math.min(desired, velocity + spec.accel * dt),
    velocities = [];
  for (let i = 0; i < 5; i++)
    velocities.push(lo + ((Math.max(lo, hi) - lo) * i) / 4);
  velocities.push(clamp(0, lo, Math.max(lo, hi)));
  let best = null;
  for (const v of velocities)
    for (let j = -4; j <= 4; j++) {
      const omega = (j * spec.turnRate) / 4;
      let q = p,
        heading = h,
        min = Infinity,
        safe = true;
      for (let k = 1; k <= 18; k++) {
        const out = unicycle(q, heading, v, omega, 0.15);
        const previous = q;
        q = out.pos;
        heading = out.heading;
        const c = clearance(w, q, "robot", time + k * 0.15);
        min = Math.min(min, c);
        const arcDeviation = Math.abs(v * omega) * 0.15 ** 2 / 8;
        if (c < margin + 0.04 || (w.operations && !sweptSegmentSafe(w, previous, q, 'robot', time + (k - 1) * 0.15, 0.15, margin + 0.04, arcDeviation)) ||
            Math.abs(v) > speedLimitAlong(w, previous, q) + 1e-8) {
          safe = false;
          break;
        }
      }
      if (!safe) continue;
      const move = unicycle(p, h, v, omega, dt);
      const angle = wrap(Math.atan2(goal[2] - q[2], goal[0] - q[0]) - heading),
        score =
          norm(q, goal) +
          0.18 * Math.abs(angle) +
          0.025 * Math.abs(omega) -
          0.05 * Math.min(2, min) +
          0.12 * Math.abs(v - desired);
      if (!best || score < best.score) {
        best = { ...move, v, omega, score };
      }
    }
  return best;
}

export function bicycle(p, heading, speed, steer, dt, spec = DEVICES.car) {
  const a = clamp(steer, -spec.maxSteer, spec.maxSteer),
    rate = (speed / spec.wheelbase) * Math.tan(a),
    h = heading + rate * dt;
  return {
    pos:
      Math.abs(rate) < 1e-9
        ? [
            p[0] + speed * Math.cos(heading) * dt,
            p[1],
            p[2] + speed * Math.sin(heading) * dt,
          ]
        : [
            p[0] + (speed / rate) * (Math.sin(h) - Math.sin(heading)),
            p[1],
            p[2] + (speed / rate) * (Math.cos(heading) - Math.cos(h)),
          ],
    heading: wrap(h),
  };
}

/** Hybrid search expands feasible forward/reverse bicycle arcs, not free-heading grid hops. */
export function planVehicle(
  w,
  start,
  goal,
  { heading = 0, margin = 0.12, time = 0 } = {},
) {
  const t0 = performance.now(),
    step = 1.4,
    res = 0.65,
    bins = 32,
    max = DEVICES.car.maxSteer;
  const key = (p, h) =>
    `${Math.round(p[0] / res)},${Math.round(p[2] / res)},${Math.round(((wrap(h) + Math.PI) / (2 * Math.PI)) * bins) % bins}`;
  const hr = 1.2,
    nx = Math.floor(w.size[0] / hr),
    nz = Math.floor(w.size[1] / hr),
    distances = new Float64Array(nx * nz).fill(Infinity),
    free = new Uint8Array(nx * nz);
  const gp = (k) => [
      ((k % nx) + 0.5) * hr - w.size[0] / 2,
      start[1],
      (Math.floor(k / nx) + 0.5) * hr - w.size[1] / 2,
    ],
    gi = (p) =>
      clamp(Math.floor((p[2] + w.size[1] / 2) / hr), 0, nz - 1) * nx +
      clamp(Math.floor((p[0] + w.size[0] / 2) / hr), 0, nx - 1);
  for (let k = 0; k < free.length; k++)
    free[k] = clearance(w, gp(k), "car", time) >= margin;
  const queue = new MinHeap(),
    goalKey = gi(goal);
  distances[goalKey] = 0;
  queue.push({ k: goalKey, f: 0 });
  while (queue.length) {
    const { k, f } = queue.pop();
    if (f > distances[k]) continue;
    const x = k % nx,
      z = Math.floor(k / nx);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const xx = x + dx,
          zz = z + dz,
          kk = zz * nx + xx;
        if (xx < 0 || xx >= nx || zz < 0 || zz >= nz || !free[kk]) continue;
        const n = f + Math.hypot(dx, dz) * hr;
        if (n < distances[kk]) {
          distances[kk] = n;
          queue.push({ k: kk, f: n });
        }
      }
  }
  const heuristic = (p) =>
    Math.max(
      norm(p, goal),
      Number.isFinite(distances[gi(p)]) ? distances[gi(p)] : norm(p, goal),
    );
  const heap = new MinHeap(),
    nodes = [],
    best = new Map();
  nodes.push({ p: start.slice(), h: heading, g: 0, parent: -1 });
  heap.push({ i: 0, f: heuristic(start) });
  best.set(key(start, heading), 0);
  let expanded = 0;
  while (heap.length && expanded < 35000) {
    const { i } = heap.pop(),
      n = nodes[i];
    if (n.g > (best.get(key(n.p, n.h)) ?? Infinity) + 1e-8) continue;
    expanded++;
    if (norm(n.p, goal) < 0.75) {
      let idx = i,
        path = [],
        controls = [];
      while (idx >= 0) {
        const v = nodes[idx];
        path.push(v.p);
        if (v.control) controls.push(v.control);
        idx = v.parent;
      }
      path.reverse();
      controls.reverse();
      return {
        ok: true,
        path,
        controls,
        length: controls.length * step,
        gridLength: n.g,
        expanded,
        ms: performance.now() - t0,
        goalTolerance: 0.75,
      };
    }
    for (const sign of [1, -1])
      for (const steer of [-max, -max / 2, 0, max / 2, max]) {
        let p = n.p,
          h = n.h,
          safe = true;
        for (let j = 0; j < 7; j++) {
          const out = bicycle(p, h, sign, steer, step / 7);
          if (!segmentSafe(w, p, out.pos, "car", time, margin + 0.04, true)) {
            safe = false;
            break;
          }
          p = out.pos;
          h = out.heading;
        }
        if (!safe) continue;
        const g = n.g + step * (sign < 0 ? 1.2 : 1) + Math.abs(steer) * 0.05,
          k = key(p, h);
        if (g >= (best.get(k) ?? Infinity)) continue;
        best.set(k, g);
        const idx = nodes.length;
        nodes.push({
          p,
          h,
          g,
          parent: i,
          control: { sign, steer, distance: step },
        });
        heap.push({ i: idx, f: g + heuristic(p) });
      }
  }
  return {
    ok: false,
    error: "当前车辆转向与尺寸约束下未找到路径；尝试移动任务点。",
    expanded,
    ms: performance.now() - t0,
  };
}

export function armIK(p) {
  const [x, y, z] = p,
    h = 0.8,
    L1 = 0.85,
    L2 = 0.8,
    R = Math.hypot(x, z),
    v = y - h,
    c = (R * R + v * v - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (Math.abs(c) > 1) return null;
  const elbow = -Math.acos(clamp(c, -1, 1)),
    shoulder =
      Math.atan2(v, R) -
      Math.atan2(L2 * Math.sin(elbow), L1 + L2 * Math.cos(elbow));
  if (shoulder < -1.8 || shoulder > 1.5 || Math.abs(elbow) > 2.8) return null;
  return [Math.atan2(z, x), shoulder, elbow, -shoulder - elbow];
}
export function armFK(q) {
  const [yaw, a, b] = q,
    r = 0.85 * Math.cos(a) + 0.8 * Math.cos(a + b),
    y = 0.8 + 0.85 * Math.sin(a) + 0.8 * Math.sin(a + b);
  return [r * Math.cos(yaw), y, r * Math.sin(yaw)];
}
export function mapFeatures(map, s, t) {
  const { width: w, height: h, cells: g } = map;
  const occ = (x, z) => g[clamp(z, 0, h - 1) * w + clamp(x, 0, w - 1)],
    local = (x, z) => {
      let n = 0,
        k = 0;
      for (let y = Math.max(0, z - 3); y < Math.min(h, z + 4); y++)
        for (let a = Math.max(0, x - 3); a < Math.min(w, x + 4); a++) {
          n += occ(a, y);
          k++;
        }
      return n / k;
    };
  const [x, z] = s,
    [a, b] = t,
    len = Math.hypot(a - x, b - z),
    n = Math.max(2, Math.floor(len * 2) + 1);
  let line = 0,
    rect = 0,
    count = 0;
  for (let i = 0; i < n; i++)
    line += occ(
      Math.floor(x + ((a - x) * i) / (n - 1) + 0.5),
      Math.floor(z + ((b - z) * i) / (n - 1) + 0.5),
    );
  for (let y = Math.min(z, b); y <= Math.max(z, b); y++)
    for (let j = Math.min(x, a); j <= Math.max(x, a); j++) {
      rect += occ(j, y);
      count++;
    }
  return [
    x / w,
    z / h,
    a / w,
    b / h,
    Math.abs(a - x) / w,
    Math.abs(b - z) / h,
    len / Math.hypot(w, h),
    g.reduce((s, v) => s + v, 0) / g.length,
    line / n,
    rect / count,
    local(x, z),
    local(a, b),
  ];
}
export function predictDistance(model, map, a, b) {
  const cell = (p) => [
    clamp(
      Math.floor((p[0] + (map.width * map.resolution) / 2) / map.resolution),
      0,
      map.width - 1,
    ),
    clamp(
      Math.floor((p[2] + (map.height * map.resolution) / 2) / map.resolution),
      0,
      map.height - 1,
    ),
  ];
  let x = mapFeatures(map, cell(a), cell(b)).map(
    (v, i) => (v - model.mean[i]) / model.std[i],
  );
  for (let l = 0; l < 3; l++) {
    const W = model.weights[l * 2],
      bias = model.weights[l * 2 + 1][0],
      y = bias.map((v, j) => v + x.reduce((s, u, i) => s + u * W[i][j], 0));
    x = l < 2 ? y.map(Math.tanh) : y;
  }
  return Math.hypot(a[0] - b[0], a[2] - b[2]) * Math.exp(clamp(x[0], 0, 2));
}
// Held–Karp open-tour optimization uses directed static planned edge costs.
// Dynamic feasibility is rechecked by the live planner before each leg.
export function optimalGoalOrder(world, start, goals, { margin = 0.12 } = {}) {
  if (goals.length > 8) throw Error("整体任务优化最多支持 8 个任务点");
  if (!goals.length) return { order: [], cost: 0, expanded: 0 };
  if (["car", "arm"].includes(world.device))
    return {
      order: goals.map((g) => g.id),
      cost: null,
      expanded: 0,
      unsupported: true,
    };
  const points = [start, ...goals.map((g) => g.pos)],
    n = goals.length,
    cost = Array.from({ length: n + 1 }, () => Array(n + 1).fill(0));
  let expanded = 0;
  for (let a = 0; a <= n; a++)
    for (let b = 1; b <= n; b++) {
      if (a === b) continue;
      const p = planPath(world, points[a], points[b], {
        margin,
        dynamic: false,
      });
      cost[a][b] = p.ok ? p.length : Infinity;
      expanded += p.expanded;
    }
  const dp = new Map(),
    parents = new Map(),
    key = (mask, j) => mask * n + j;
  for (let j = 0; j < n; j++) dp.set(key(1 << j, j), cost[0][j + 1]);
  for (let mask = 1; mask < 1 << n; mask++)
    for (let j = 0; j < n; j++) {
      const k = key(mask, j),
        v = dp.get(k);
      if (v === undefined) continue;
      for (let q = 0; q < n; q++)
        if (!(mask & (1 << q))) {
          const nk = key(mask | (1 << q), q),
            nv = v + cost[j + 1][q + 1];
          if (nv < (dp.get(nk) ?? Infinity)) {
            dp.set(nk, nv);
            parents.set(nk, j);
          }
        }
    }
  const all = (1 << n) - 1;
  let end = 0,
    best = Infinity;
  for (let j = 0; j < n; j++)
    if ((dp.get(key(all, j)) ?? Infinity) < best) {
      best = dp.get(key(all, j));
      end = j;
    }
  if (!Number.isFinite(best))
    return {
      order: goals.map((g) => g.id),
      cost: null,
      expanded,
      unreachable: true,
    };
  const order = [];
  let mask = all;
  while (mask) {
    order.push(goals[end].id);
    const parent = parents.get(key(mask, end));
    mask ^= 1 << end;
    end = parent;
  }
  return { order: order.reverse(), cost: best, expanded };
}
export class Mission {
  constructor(
    world,
    { speed = 1, margin = 0.12, ordering = "exact", model = null } = {},
  ) {
    this.world = world;
    this.speedScale = clamp(speed, 0.25, 1.5);
    this.margin = margin;
    this.ordering = ordering;
    this.model = model;
    this.pos = world.start.slice();
    this.heading = 0;
    this.speed = 0;
    this.t = 0;
    this.status = "ready";
    this.completed = [];
    this.remaining = world.goals.map((g) => ({ ...g, pos: g.pos.slice() }));
    this.path = [];
    this.route = [];
    this.index = 1;
    this.distance = 0;
    this.replans = 0;
    this.safetyStops = 0;
    this.collisions = 0;
    this.minClearance = Infinity;
    this.minSweptClearance = Infinity;
    this.serviceTime_s = 0;
    this.waitTime_s = 0;
    this.zoneViolationTime_s = 0;
    this.zoneViolationCount = 0;
    this.emergencyStops = 0;
    this.operationPhase = 'transit';
    this.serviceRemaining_s = 0;
    this.log = [];
    this.telemetry = [];
    this.joints = armIK([1, 1, 0.1]) || [0, 0, 1, 0];
    this.armStage = 0;
    this.armProgress = 0;
    this.target = null;
    this.gripperClosed = false;
    this.carrying = false;
    this.payloadPosition =
      world.device === "arm"
        ? world.goals[0].pos.map((v, i) => v - (i === 1 ? 0.08 : 0))
        : null;
    this.armPhaseName = "";
    this.planMS = 0;
    this.expanded = 0;
    if (world.device === "arm") this.pos = armFK(this.joints);
  }
  event(kind, text) {
    this.log.push({ t: +this.t.toFixed(2), kind, text });
  }
  plan() {
    if (!this.remaining.length) {
      this.armPhaseName = "";
      this.status = "completed";
      this.operationPhase = 'complete';
      this.speed = 0;
      this.event("complete", "全部任务点已完成");
      return true;
    }
    if (this.world.device === "arm") {
      this.target = this.remaining[0];
      if (!armIK(this.target.pos)) {
        this.status = "blocked";
        this.event("error", "任务点超出关节限制或可达工作空间");
        return false;
      }
      const above = this.target.pos.slice();
      above[1] += 0.22;
      const approach = armIK(above) ? above : this.target.pos.slice();
      const action =
        this.target.id === "T1"
          ? "闭合夹爪 / 理想附着"
          : this.target.id === "T2"
            ? "打开夹爪 / 理想释放"
            : "保持检验姿态";
      this.armPhases = [
        { name: "接近 " + this.target.name, pos: approach },
        { name: "下降至 " + this.target.name, pos: this.target.pos },
        { name: action, pos: this.target.pos, hold: true },
        { name: "抬离 " + this.target.name, pos: approach },
      ];
      this.armStage = 0;
      this.path = [this.pos.slice(), approach, this.target.pos.slice()];
      this.status = "running";
      return this.prepareArmPhase();
    }
    if (this.ordering === "optimal" && !this.optimizedOrder) {
      const t = performance.now();
      this.optimizedOrder = optimalGoalOrder(
        this.world,
        this.pos,
        this.remaining,
        { margin: this.margin },
      );
      this.planMS += performance.now() - t;
      this.expanded += this.optimizedOrder.expanded;
      this.event(
        "ordering",
        "整体顺序 " + this.optimizedOrder.order.join(" → ") + " · 静态几何成本",
      );
    }
    let candidates = this.remaining.map((g) => ({
      g,
      score:
        this.ordering === "learned" && this.model && this.world.barn
          ? predictDistance(this.model, this.world.barn, this.pos, g.pos)
          : norm(this.pos, g.pos),
    }));
    const solve = (g) =>
      this.world.device === "car"
        ? planVehicle(this.world, this.pos, g.pos, {
            heading: this.heading,
            margin: this.margin,
            time: this.t,
          })
        : planPath(this.world, this.pos, g.pos, {
            margin: this.margin,
            time: this.t,
          });
    if (this.ordering === "exact" && this.world.device !== "car")
      candidates = candidates.map((c) => {
        const plan = planPath(this.world, this.pos, c.g.pos, {
          margin: this.margin,
          time: this.t,
        });
        // Ranking requires every candidate search, including rejected candidates.
        // Count each search here; do not count the selected cached plan again.
        this.planMS += plan.ms;
        this.expanded += plan.expanded;
        return { ...c, plan, score: plan.ok ? plan.length : Infinity };
      });
    if (
      this.ordering === "optimal" &&
      this.optimizedOrder &&
      !this.optimizedOrder.unsupported
    )
      candidates.forEach(
        (c) => (c.score = this.optimizedOrder.order.indexOf(c.g.id)),
      );
    candidates.sort((a, b) => a.score - b.score);
    for (const c of candidates) {
      const p = c.plan || solve(c.g);
      if (!c.plan) {
        this.planMS += p.ms;
        this.expanded += p.expanded;
      }
      if (p.ok) {
        this.target = c.g;
        this.path = p.path;
        this.controls = p.controls;
        this.controlIndex = 0;
        this.controlProgress = 0;
        this.index = 1;
        this.route = this.path;
        this.status = "running";
        if (this.world.device !== "car" && this.t === 0 && this.path[1])
          this.heading = Math.atan2(
            this.path[1][2] - this.pos[2],
            this.path[1][0] - this.pos[0],
          );
        this.event(
          "plan",
          `${c.g.id} · ${p.length.toFixed(2)} m · ${p.expanded} 扩展节点`,
        );
        return true;
      }
    }
    this.status = "blocked";
    this.speed = 0;
    this.event(
      "error",
      "所有剩余任务点当前不可达；可关闭动态障碍或调整间距再重置。",
    );
    return false;
  }
  prepareArmPhase() {
    const phase = this.armPhases[this.armStage];
    this.armPhaseName = phase.name;
    this.armStart = this.joints.slice();
    this.armEnd = armIK(phase.pos);
    if (!this.armEnd) {
      this.status = "blocked";
      this.event("error", "阶段目标不可达");
      return false;
    }
    const dq = this.armEnd.map((v, i) => Math.abs(wrap(v - this.armStart[i])));
    this.armDuration = phase.hold
      ? 0.6
      : Math.max(
          0.4,
          (1.5 * (1.65 * (dq[0] + dq[1]) + 0.8 * dq[2])) / DEVICES.arm.maxSpeed,
          (1.5 * Math.max(...dq)) / 0.65,
        );
    this.armProgress = 0;
    this.event("phase", this.target.id + " · " + phase.name);
    return true;
  }
  start() {
    if (this.status === "paused") {
      this.status = "running";
      this.event("resume", "继续执行");
      return true;
    }
    if (this.status === "ready") return this.plan();
    return false;
  }
  pause() {
    if (this.status === "running") {
      this.status = "paused";
      this.event("pause", "手动暂停");
    }
  }
  tick(dt = 0.05) {
    if (this.status !== "running") return;
    dt = clamp(dt, 0.001, 0.05);
    this.stepFrom = this.pos.slice();
    this.stepTime = this.t;
    this.stepDuration = dt;
    this.stepArcDeviation = 0;
    this.t += dt;
    if (this.t > 360) {
      this.status = "timeout";
      this.event("error", "超过 360 秒模拟时间；保存轨迹后调整任务。");
      return;
    }
    if (this.world.device === "arm") {
      this.armProgress = Math.min(
        1,
        this.armProgress + (dt * this.speedScale) / this.armDuration,
      );
      const u = this.armProgress ** 2 * (3 - 2 * this.armProgress);
      this.joints = this.armStart.map(
        (v, i) => v + wrap(this.armEnd[i] - v) * u,
      );
      const p = armFK(this.joints),
        travel = norm(this.pos, p);
      this.speed = travel / dt;
      this.distance += travel;
      this.pos = p;
      if (this.carrying)
        this.payloadPosition = p.map((v, i) => v - (i === 1 ? 0.08 : 0));
      if (this.armProgress === 1) {
        const phase = this.armPhases[this.armStage];
        if (phase.hold) {
          if (this.target.id === "T1") {
            this.gripperClosed = true;
            this.carrying = true;
            this.payloadPosition = p.map((v, i) => v - (i === 1 ? 0.08 : 0));
            this.event("attach", "零件按末端位置理想附着；无接触力求解");
          } else if (this.target.id === "T2") {
            this.gripperClosed = false;
            this.carrying = false;
            this.payloadPosition = p.map((v, i) => v - (i === 1 ? 0.08 : 0));
            this.event("release", "零件在装配位理想释放；无接触力求解");
          }
          this.event(
            "arrive",
            this.target.name +
              " · 末端误差 " +
              norm(p, this.target.pos).toFixed(4) +
              " m",
          );
        }
        this.armStage++;
        if (this.armStage < this.armPhases.length) this.prepareArmPhase();
        else {
          this.completed.push(this.target.id);
          this.remaining = this.remaining.filter(
            (g) => g.id !== this.target.id,
          );
          this.plan();
        }
      }
      this.record();
      return;
    }
    if (this.operationPhase === 'service') {
      const elapsed = Math.min(dt, this.serviceRemaining_s);
      this.serviceRemaining_s = Math.max(0, this.serviceRemaining_s - elapsed);
      this.serviceTime_s += elapsed;
      this.speed = 0;
      this.linearVelocity = 0;
      this.record();
      if (this.serviceRemaining_s < 1e-8) this.finishTask();
      return;
    }
    const spec = DEVICES[this.world.device];
    if (this.world.device === "car" && this.controls) {
      const c = this.controls[this.controlIndex];
      if (!c) {
        this.speed = Math.max(0, this.speed - spec.accel * dt);
        if (this.speed === 0) this.arrive();
        this.record();
        return;
      }
      const left = c.distance - this.controlProgress,
        last = this.controlIndex === this.controls.length - 1;
      const desired = Math.min(
        spec.maxSpeed * this.speedScale,
        brakingSpeedLimit(this.world, this.pos, this.path.slice(this.controlIndex + 1), spec.accel, dt),
        Math.sqrt(
          2 * spec.accel * Math.max(0, last ? left : Math.min(left, 2)),
        ),
      );
      this.speed += clamp(
        desired - this.speed,
        -spec.accel * dt,
        spec.accel * dt,
      );
      const travel = Math.min(left, this.speed * dt),
        out = bicycle(this.pos, this.heading, c.sign, c.steer, travel);
      if (
        !sweptSegmentSafe(
          this.world,
          this.pos,
          out.pos,
          "car",
          this.t - dt,
          dt,
          this.margin,
          Math.abs(this.speed ** 2 * Math.tan(c.steer) / spec.wheelbase) * dt ** 2 / 8,
        )
      ) {
        this.speed = 0;
        this.linearVelocity = 0;
        this.stepArcDeviation = 0;
        this.safetyStops++;
        this.interlock();
        if (this.t - (this.lastReplan ?? -10) > 1) {
          this.lastReplan = this.t;
          this.replans++;
          const p = planVehicle(this.world, this.pos, this.target.pos, {
            heading: this.heading,
            margin: this.margin,
            time: this.t,
          });
          this.planMS += p.ms;
          this.expanded += p.expanded;
          if (p.ok) {
            this.controls = p.controls;
            this.controlIndex = 0;
            this.controlProgress = 0;
            this.path = p.path;
            this.event("replan", "车辆可行运动被阻挡，重新搜索转向路径");
          }
        }
        this.record();
        return;
      }
      this.linearVelocity = c.sign * this.speed;
      this.interlocked = false;
      this.stepArcDeviation = Math.abs(this.speed ** 2 * Math.tan(c.steer) / spec.wheelbase) * dt ** 2 / 8;
      this.distance += travel;
      this.controlProgress += travel;
      this.pos = out.pos;
      this.heading = out.heading;
      this.minClearance = Math.min(
        this.minClearance,
        clearance(this.world, this.pos, "car", this.t),
      );
      if (c.distance - this.controlProgress < 1e-8) {
        this.controlIndex++;
        this.controlProgress = 0;
      }
      this.record();
      return;
    }
    let next = this.path[this.index];
    if (!next) {
      this.arrive();
      return;
    }
    const tolerance = this.world.device === "car" ? 0.7 : 0.1;
    if (
      norm(this.pos, next) < tolerance &&
      (this.index < this.path.length - 1 || this.speed <= spec.accel * dt)
    ) {
      this.index++;
      next = this.path[this.index];
      if (!next) {
        this.arrive();
        return;
      }
    }
    const distance = norm(this.pos, next),
      angle = Math.atan2(next[2] - this.pos[2], next[0] - this.pos[0]),
      error = wrap(angle - this.heading);
    let desired = Math.min(
      spec.maxSpeed * this.speedScale,
      brakingSpeedLimit(this.world, this.pos, this.path.slice(this.index), spec.accel, dt),
      Math.sqrt(
        2 *
          spec.accel *
          Math.max(
            0,
            distance - (this.index === this.path.length - 1 ? tolerance : 0.03),
          ),
      ),
    );
    let p,
      heading = this.heading;
    if (this.world.device === "car") {
      desired *= Math.max(0.18, Math.cos(error));
      const steer = Math.atan2(
        2 * spec.wheelbase * Math.sin(error),
        Math.max(1.5, distance),
      );
      this.speed += clamp(
        desired - this.speed,
        -spec.accel * dt,
        spec.accel * dt,
      );
      const out = bicycle(this.pos, this.heading, this.speed, steer, dt);
      p = out.pos;
      heading = out.heading;
    } else if (this.world.device === "robot") {
      const actor = this.world.dynamic.enabled
          ? dynamicAt(this.world, this.t)
          : null,
        near =
          actor &&
          Math.hypot(this.pos[0] - actor[0], this.pos[2] - actor[2]) < 6;
      const avoid =
        near || (this.linearVelocity ?? 0) < 0
          ? dynamicWindow(
              this.world,
              this.pos,
              this.heading,
              this.linearVelocity ?? this.speed,
              next,
              this.world.operations ? this.t - dt : this.t,
              dt,
              { margin: this.margin, speedScale: this.speedScale, speedCap: this.world.operations ? desired : Infinity },
            )
          : null;
      if (avoid) {
        p = avoid.pos;
        heading = avoid.heading;
        this.linearVelocity = avoid.v;
        this.speed = Math.abs(avoid.v);
        this.stepArcDeviation = Math.abs(avoid.v * avoid.omega) * dt ** 2 / 8;
      } else {
        // Failure of predictive local control is not permission to resume a
        // blind straight-line command. Decelerate while retaining turn authority.
        if (near && this.world.operations) desired = 0;
        heading = wrap(
          this.heading + clamp(error, -spec.turnRate * dt, spec.turnRate * dt),
        );
        desired *= Math.max(0, Math.cos(error));
        if (Math.abs(error) > 0.7) desired = 0;
        this.speed += clamp(
          desired - this.speed,
          -spec.accel * dt,
          spec.accel * dt,
        );
        p = [
          this.pos[0] + this.speed * Math.cos(heading) * dt,
          this.pos[1],
          this.pos[2] + this.speed * Math.sin(heading) * dt,
        ];
        this.linearVelocity = this.speed;
      }
    } else {
      this.speed += clamp(
        desired - this.speed,
        -spec.accel * dt,
        spec.accel * dt,
      );
      const step = Math.min(distance, this.speed * dt);
      p = this.pos.map((v, i) => v + ((next[i] - v) * step) / distance);
      heading = angle;
    }
    // A circular differential-drive footprint can safely rotate in place. Preserve the
    // bounded rotation when a translation is vetoed, otherwise the same rejected
    // heading traps the controller at an obstacle corner indefinitely.
    if (
      !sweptSegmentSafe(
        this.world,
        this.pos,
        p,
        this.world.device,
        this.t - dt,
        dt,
        this.margin,
        this.stepArcDeviation,
      ) || this.speed > speedLimitAlong(this.world, this.pos, p) + 1e-8
    ) {
      if (this.world.device === "robot") this.heading = heading;
      this.speed = 0;
      this.linearVelocity = 0;
      this.stepArcDeviation = 0;
      this.safetyStops++;
      this.interlock();
      if (this.t - (this.lastReplan ?? -10) > 1) {
        this.lastReplan = this.t;
        const result = planPath(this.world, this.pos, this.target.pos, {
          margin: this.margin,
          time: this.t,
        });
        this.replans++;
        this.planMS += result.ms;
        this.expanded += result.expanded;
        if (result.ok) {
          this.path = result.path;
          this.index = 1;
          this.event("replan", "预测运动未通过间距检查；重新规划");
        } else this.event("wait", "局部路径被阻挡，停驻等待");
      }
      this.record();
      return;
    }
    this.distance += norm(this.pos, p);
    this.interlocked = false;
    this.pos = p;
    this.heading = heading;
    this.minClearance = Math.min(
      this.minClearance,
      clearance(this.world, p, this.world.device, this.t),
    );
    this.record();
  }
  arrive() {
    const seconds = serviceTimeFor(this.world, this.target.id);
    if (seconds > 0) {
      this.serviceRemaining_s = seconds;
      this.operationPhase = 'service';
      this.speed = 0;
      this.linearVelocity = 0;
      this.event('service_start', `${this.target.name} · 到站作业 ${seconds.toFixed(1)} s`);
      this.record();
      return;
    }
    this.record();
    this.finishTask();
  }
  finishTask() {
    this.completed.push(this.target.id);
    this.remaining = this.remaining.filter((g) => g.id !== this.target.id);
    this.speed = 0;
    this.linearVelocity = 0;
    if (this.operationPhase === 'service') this.event('service_complete', `${this.target.name} · 到站作业完成`);
    this.operationPhase = 'transit';
    this.event("arrive", `${this.target.name} 已到达`);
    this.plan();
  }
  interlock() {
    if (!this.interlocked) {
      this.emergencyStops++;
      this.event('interlock', '连续间距 / 区域速度校验拦截本步；理想停驻，非实机制动保证');
    }
    this.interlocked = true;
  }
  record() {
    if (this.world.device !== "arm") {
      const c = this.stepFrom
        ? sweptClearance(this.world, this.stepFrom, this.pos, this.world.device, this.stepTime, this.stepDuration, this.stepArcDeviation || 0)
        : clearance(this.world, this.pos, this.world.device, this.t);
      this.minClearance = Math.min(this.minClearance, c);
      this.minSweptClearance = Math.min(this.minSweptClearance, c);
      const dt = this.lastRecordedTime === this.t ? 0 : this.stepDuration || 0;
      this.lastRecordedTime = this.t;
      if (this.speed < 1e-6 && this.operationPhase === 'transit') this.waitTime_s += dt;
      const violating = this.speed > speedLimitAlong(this.world, this.stepFrom || this.pos, this.pos) + 1e-6;
      if (violating) { this.zoneViolationTime_s += dt; if (!this.inZoneViolation) this.zoneViolationCount++; }
      this.inZoneViolation = violating;
      if (c < 0) {
        if (!this.inCollision)
          this.event(
            "collision",
            "连续包络检查发现重叠或保守风险；此回合不能计为安全成功",
          );
        if (!this.inCollision) this.collisions++;
        this.inCollision = true;
      } else this.inCollision = false;
    }
    if (!this.telemetry.length || this.t - this.telemetry.at(-1).t >= 0.25)
      this.telemetry.push({
        t: +this.t.toFixed(2),
        speed: +this.speed.toFixed(3),
        clearance: Number.isFinite(this.minClearance)
          ? +this.minClearance.toFixed(3)
          : null,
        pos: this.pos.map((v) => +v.toFixed(4)),
        heading: this.heading,
        operationPhase: this.operationPhase,
        serviceRemaining_s: +this.serviceRemaining_s.toFixed(2),
        speedLimit_mps: Number.isFinite(speedLimitAt(this.world, this.pos)) ? speedLimitAt(this.world, this.pos) : null,
        joints: this.world.device === "arm" ? this.joints.slice() : undefined,
        armPhase: this.world.device === "arm" ? this.armPhaseName : undefined,
        gripperClosed:
          this.world.device === "arm" ? this.gripperClosed : undefined,
        payloadPosition:
          this.world.device === "arm"
            ? this.payloadPosition.slice()
            : undefined,
      });
  }
  export() {
    return {
      schema: "relverify3d.mission.v3",
      world: this.world,
      configuration: {
        speed: this.speedScale,
        margin: this.margin,
        ordering: this.ordering,
        model: this.ordering === "learned" ? "cost-model.v1" : null,
      },
      result: {
        metricVersion: METRIC_VERSION,
        controllerVersion: this.world.operations ? 'predictive-industrial-v1' : 'continuous-legacy-control-v1',
        status: this.status,
        simTime: this.t,
        distance: this.distance,
        completed: this.completed,
        replans: this.world.device === "arm" ? null : this.replans,
        safetyStops: this.world.device === "arm" ? null : this.safetyStops,
        collisions: this.world.device === "arm" ? null : this.collisions,
        collisionChecksModelled: this.world.device !== "arm",
        minClearance: Number.isFinite(this.minClearance)
          ? this.minClearance
          : null,
        planningMS: this.planMS,
        expanded: this.expanded,
        serviceTime_s: this.serviceTime_s,
        waitTime_s: this.waitTime_s,
        zoneViolationTime_s: this.zoneViolationTime_s,
        zoneViolationCount: this.zoneViolationCount,
        emergencyStops: this.world.device === 'arm' ? null : this.emergencyStops,
        minSweptClearance: Number.isFinite(this.minSweptClearance) ? this.minSweptClearance : null,
      },
      events: this.log,
      telemetry: this.telemetry,
      limitations: [
        "Deterministic kinematic simulator; no hardware controller",
        "Geometry known to planner; dynamic actor position available",
        "Speed-zone braking envelope uses known path geometry; last-resort interlock is an ideal stop, not a physical braking guarantee",
        "Continuous moving-actor clearance uses a conservative analytic sinusoidal chord-error bound",
        "Minimum clearance is a conservative swept lower bound; collision events include conservative overlap risk rather than contact-force measurements",
        "Car uses feasible Hybrid A* forward/reverse bicycle arcs with .75m arrival tolerance",
        "Arm staged approach/grip/transfer/release uses ideal kinematic attachment without contact dynamics",
        "MLP predicts grid path cost only on BARN distribution",
      ],
    };
  }
}
