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
export function armAction(goal) {
  return goal.action || (goal.id === "T1" ? "pick" : goal.id === "T2" ? "place" : "inspect");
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
// Exact actor X range over a closed interval, including every interior sine extremum.
// Comparing a whole spatial segment against this range is conservative when the
// device moves; for a stationary device it is the exact temporal clearance.
export function actorIntervalClearance(w, a, b, start, duration) {
  if (!w.dynamic.enabled) return Infinity;
  const actor=w.dynamic, route=actor.route;
  const span=route?.span ?? w.size[0]*.26;
  const rate=Number.isFinite(route?.maxSpeed) && span>0 ? route.maxSpeed/span : .32;
  const centre=dynamicAt(w,0), phases=[start*rate,(start+duration)*rate].sort((x,y)=>x-y);
  const [lo,hi]=phases, lowSin=Math.min(Math.sin(lo),Math.sin(hi)), highSin=Math.max(Math.sin(lo),Math.sin(hi));
  const contains=(phase)=>Math.ceil((lo-phase)/(2*Math.PI))<=Math.floor((hi-phase)/(2*Math.PI));
  const ext=[span*(contains(-Math.PI/2)?-1:lowSin),span*(contains(Math.PI/2)?1:highSin)].sort((x,y)=>x-y);
  const xlo=centre[0]+ext[0], xhi=centre[0]+ext[1], z=centre[2];
  const radius=w.device==='robot' && w.kind==='barn' ? .14 : DEVICES[w.device].radius;
  const squared=w.device==='drone' ? segmentBoxDistance2(a,b,[xlo,0,z],[xhi,actor.height??actor.radius*2,z]) :
    segmentBoxDistance2([a[0],a[2]],[b[0],b[2]],[xlo,z],[xhi,z]);
  return Math.sqrt(squared)-radius-actor.radius;
}

/** Exact full-period footprint of the authored X-directed sinusoidal route.
 * A circle swept over its centre segment is a capsule. Static fixtures use
 * rectangular ground footprints, exactly as in the movement model. */
export function inspectActorRoute(w) {
  if (!w.dynamic.enabled) return null;
  const center = dynamicAt(w, 0), radius = w.dynamic.radius;
  const route = w.dynamic.route, span = route?.span ?? w.size[0] * .26;
  const rate = Number.isFinite(route?.maxSpeed) && span > 0 ? route.maxSpeed / span : .32;
  const extent = rate ? Math.abs(span) : 0, left = center[0] - extent, right = center[0] + extent;
  const z = center[2];
  let minimum = w.size[0] / 2 - Math.max(Math.abs(left), Math.abs(right)) - radius;
  let limiter = {kind:"boundary", id:Math.abs(left)>Math.abs(right)?"X-":"X+"};
  const zGap = w.size[1] / 2 - Math.abs(z) - radius;
  if (zGap < minimum) {
    minimum = zGap;
    limiter = {kind:"boundary", id:z<0?"Z-":"Z+"};
  }
  for (let index = 0; index < w.obstacles.length; index++) {
    const o = w.obstacles[index];
    const dx = Math.max(o.x - o.sx / 2 - right, left - (o.x + o.sx / 2), 0);
    const dz = Math.max(Math.abs(z - o.z) - o.sz / 2, 0);
    const gap = Math.hypot(dx, dz) - radius;
    if (gap < minimum) {
      minimum = gap;
      limiter = {kind:"obstacle", id:o.id ?? null, obstacleIndex:index};
    }
  }
  return {method:"swept-capsule", startXZ:[left,z], endXZ:[right,z],
    minClearance_m:minimum, limiter, maxSpeed_mps:Math.abs(span * rate)};
}
export function clearance(
  w,
  p,
  device = w.device,
  time = 0,
  includeDynamic = true,
  witness = null,
) {
  const spec = DEVICES[device],
    r = device === "robot" && w.kind === "barn" ? 0.14 : spec.radius;
  const xGap = w.size[0] / 2 - Math.abs(p[0]),
    zGap = w.size[1] / 2 - Math.abs(p[2]),
    yGap = device === "drone" ? Math.min(p[1], w.height - p[1]) : Infinity;
  let d = Math.min(xGap, zGap, yGap) - r;
  if (witness) {
    witness.kind = "boundary";
    witness.id = xGap <= zGap && xGap <= yGap ? (p[0] < 0 ? "X-" : "X+") :
      zGap <= yGap ? (p[2] < 0 ? "Z-" : "Z+") : (p[1] <= w.height / 2 ? "Y-" : "Y+");
    witness.obstacleIndex = null;
  }
  for (let index = 0; index < w.obstacles.length; index++) {
    const o = w.obstacles[index];
    const dx = Math.max(Math.abs(p[0] - o.x) - o.sx / 2, 0),
      dz = Math.max(Math.abs(p[2] - o.z) - o.sz / 2, 0),
      dy = device === "drone" ? Math.max(p[1] - o.h, -p[1], 0) : 0;
    const gap = Math.hypot(dx, dz, dy) - r;
    if (gap < d) {
      d = gap;
      if (witness) { witness.kind = "obstacle"; witness.id = o.id ?? null; witness.obstacleIndex = index; }
    }
  }
  if (includeDynamic && w.dynamic.enabled) {
    const q = dynamicAt(w, time),
      dy = device === "drone" ? Math.max(p[1] - (w.dynamic.height ?? w.dynamic.radius * 2), -p[1], 0) : 0;
    const gap = Math.hypot(p[0] - q[0], p[2] - q[2], dy) - r - w.dynamic.radius;
    if (gap < d) {
      d = gap;
      if (witness) { witness.kind = "dynamic"; witness.id = "dynamic"; witness.obstacleIndex = null; }
    }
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
    if (Math.min(w.size[0] / 2 - Math.abs(p[0]), w.size[1] / 2 - Math.abs(p[2])) < r + margin - 1e-12)
      return false;
    if (drone && Math.min(p[1], w.height - p[1]) < r + margin - 1e-12) return false;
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
export function sweptClearance(w, a, b, device = w.device, startTime = 0, duration = 0.05, arcDeviation = 0, witness = null) {
  const drone = device === 'drone';
  const r = device === 'robot' && w.kind === 'barn' ? 0.14 : DEVICES[device].radius;
  // An axis boundary's minimum on a straight segment occurs at an endpoint.
  // The segment/box check below already includes the endpoints for every fixture.
  let best = Math.min(w.size[0] / 2 - Math.max(Math.abs(a[0]), Math.abs(b[0])),
    w.size[1] / 2 - Math.max(Math.abs(a[2]), Math.abs(b[2]))) - r;
  if (drone) best = Math.min(best, Math.min(a[1], b[1]) - r, w.height - Math.max(a[1], b[1]) - r);
  let kind = 'boundary', proxyId = 'world', obstacleIndex = null;
  const aa = drone ? a : [a[0], a[2]], bb = drone ? b : [b[0], b[2]];
  for (let index = 0; index < w.obstacles.length; index++) {
    const o = w.obstacles[index];
    const lo = drone ? [o.x - o.sx / 2, 0, o.z - o.sz / 2] : [o.x - o.sx / 2, o.z - o.sz / 2];
    const hi = drone ? [o.x + o.sx / 2, o.h, o.z + o.sz / 2] : [o.x + o.sx / 2, o.z + o.sz / 2];
    const d = Math.sqrt(segmentBoxDistance2(aa, bb, lo, hi)) - r;
    if (d < best) { best = d; kind = 'obstacle'; proxyId = o.id ?? null; obstacleIndex = index; }
  }
  const moving = dynamicSweepClearance(w, a, b, device, startTime, duration);
  if (moving < best) { best = moving; kind = 'dynamic'; proxyId = 'dynamic'; obstacleIndex = null; }
  if (witness) {
    witness.kind = kind;
    witness.id = proxyId;
    if ('obstacleIndex' in witness) witness.obstacleIndex = obstacleIndex;
  }
  return best - arcDeviation;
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
/** Try the medial line of a narrow ground opening between overlapping fixture faces.
 * The two mouth points are merely proposals. Accept only after every segment of
 * every returned edge passes the continuous clearance check. If individual
 * openings cannot span the route, search a bounded graph over their mouths.
 */
function connectGroundOpening(w, start, goal, options) {
  const {device = w.device, margin = .12, time = 0, dynamic = true, shortcut = true} = options;
  if (device !== "robot" || !shortcut || w.obstacles.length > 64) return null;
  const r = (w.kind === "barn" ? .14 : DEVICES.robot.radius) + margin;
  const proposals = [];
  for (const crossX of [false, true]) {
    const across = crossX ? 0 : 2, along = crossX ? 2 : 0;
    const faces = w.obstacles.map(o => {
      const v = crossX ? o.x : o.z, vHalf = (crossX ? o.sx : o.sz) / 2;
      const u = crossX ? o.z : o.x, uHalf = (crossX ? o.sz : o.sx) / 2;
      return {vLo:v-vHalf,vHi:v+vHalf,uLo:u-uHalf,uHi:u+uHalf};
    }).sort((a,b) => a.vLo - b.vLo);
    for (let i = 0; i < faces.length; i++) for (let j = i+1; j < faces.length; j++) {
      const a = faces[i], b = faces[j], width = b.vLo - a.vHi;
      if (width >= 2*r + w.gridResolution) break;
      if (width < 2*r - 1e-12 || Math.min(a.uHi,b.uHi) <= Math.max(a.uLo,b.uLo)) continue;
      const middle = (a.vHi + b.vLo) / 2;
      // Bound both lips beyond the expanded faces so the approach can turn.
      const near = Math.min(a.uLo,b.uLo)-r, far = Math.max(a.uHi,b.uHi)+r;
      const entry = start.slice(), exit = goal.slice();
      entry[across] = exit[across] = middle;
      entry[along] = start[along]<goal[along] ? near : far;
      exit[along] = start[along]<goal[along] ? far : near;
      if (norm(start,exit)+norm(entry,goal) < norm(start,entry)+norm(exit,goal))
        proposals.push({entry:exit,exit:entry});
      else proposals.push({entry,exit});
    }
  }
  for (const p of proposals) p.length = norm(start,p.entry)+norm(p.entry,p.exit)+norm(p.exit,goal);
  proposals.sort((a,b) => a.length-b.length);
  const safe = (a,b) => segmentSafe(w,a,b,device,time,margin,dynamic);
  const checked = new Set(), mouths = new Map();
  for (const {entry,exit,length} of proposals) {
    const key = entry.join(',')+'|'+exit.join(',');
    if (checked.has(key)) continue;
    checked.add(key);
    if (safe(entry,exit)) {
      if (safe(start,entry) && safe(exit,goal)) {
        const path = [start.slice(),entry,exit,goal.slice()];
        return {ok:true,path,raw:path,length,gridLength:null,connectorChecks:checked.size};
      }
      mouths.set(entry.join(','), entry);
      mouths.set(exit.join(','), exit);
    }
    if (checked.size === 32) break;
  }
  if (mouths.size < 2) return null;
  // Each settled vertex only tests edges to unsettled vertices, so at most
  // 66 * 65 / 2 edge certificates are needed, even in a disconnected layout.
  const points = [start, goal, ...mouths.values()];
  const distance = Array(points.length).fill(Infinity), parent = new Int16Array(points.length);
  const settled = new Uint8Array(points.length), frontier = new MinHeap();
  let visibilityChecks = 0;
  distance[0] = 0;
  frontier.push({k:0, f:norm(start,goal)});
  while (frontier.length) {
    const {k} = frontier.pop();
    if (settled[k]) continue;
    if (k === 1) {
      const path = [];
      for (let i = k; ; i = parent[i]) {
        path.push(points[i].slice());
        if (i === 0) break;
      }
      path.reverse();
      return {ok:true,path,raw:path,length:distance[k],gridLength:null,
        connectorChecks:checked.size,visibilityNodes:points.length,visibilityChecks};
    }
    settled[k] = 1;
    for (let i = 1; i < points.length; i++) {
      if (settled[i]) continue;
      const candidate = distance[k] + norm(points[k],points[i]);
      if (candidate >= distance[i]) continue;
      visibilityChecks++;
      if (!safe(points[k],points[i])) continue;
      distance[i] = candidate;
      parent[i] = k;
      frontier.push({k:i, f:candidate + norm(points[i], goal)});
    }
  }
  return null;
}
/** A second lattice is attempted only after the primary graph fails. All returned
 * edges use the original geometry, device radius and requested margin. */
export function planPath(w, start, goal, options = {}) {
  const started = performance.now();
  const budget = Number.isFinite(options.maxExpanded) ? clamp(Math.floor(options.maxExpanded),0,85000) : 85000;
  const first = searchGridPath(w, start, goal, options, w.gridResolution, false, budget);
  let result = first, attempts = 1, expanded = first.expanded;
  if (!first.ok && first.canRefine && expanded < budget) {
    result = searchGridPath(w, start, goal, options, w.gridResolution / 2, true, budget - expanded);
    expanded += result.expanded;
    attempts++;
  }
  let method = attempts === 2 ? "refined-grid" : result.ok && !expanded ? "direct" : "grid";
  if (!result.ok && result.canRefine) {
    const portal = connectGroundOpening(w, start, goal, options);
    if (portal) { result = portal; method = portal.visibilityNodes ? "opening-graph" : "opening-centre"; }
  }
  const {canRefine, ...data} = result;
  return { ...data, expanded, ms: performance.now() - started,
    search: {method, resolution_m: attempts === 2 ? w.gridResolution / 2 : w.gridResolution,
      attempts, expanded, ...(result.connectorChecks ? {connectorChecks:result.connectorChecks} : {}),
      ...(result.visibilityNodes ? {visibilityNodes:result.visibilityNodes,visibilityChecks:result.visibilityChecks} : {})} };
}
function searchGridPath(
  w, start, goal,
  { device = w.device, margin = 0.12, time = 0, dynamic = true, shortcut = true,
    heuristic = w.operations ? "grid" : "euclidean" },
  res, refined, budget,
) {
  const drone = device === "drone";
  // The recovery lattice includes the highest usable altitude: a ceiling-height
  // passage can disappear when every layer is rounded down from the floor.
  const top = w.height - DEVICES.drone.radius - margin;
  const ny = drone ? (refined ? Math.max(1, 1 + Math.floor((top - DEVICES.drone.radius - margin) / res)) :
    Math.floor((w.height - 1) / res)) : 1;
  const base = drone ? (refined ? top - (ny - 1) * res : 0.6) : goal[1];
  const nx = Math.floor(w.size[0] / res), nz = Math.floor(w.size[1] / res);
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
    };
  if (shortcut && segmentSafe(w, start, goal, device, time, margin, dynamic))
    return {
      ok: true,
      path: [start.slice(), goal.slice()],
      raw: [start.slice(), goal.slice()],
      length: norm(start, goal),
      gridLength: norm(start, goal),
      expanded: 0,
    };
  const cached = new Map(),
    free = (c) => {
      const k = id(c);
      if (!cached.has(k))
        cached.set(k, clearance(w, point(c), device, time, dynamic) >= margin - 1e-12);
      return cached.get(k);
    };
  const anchors = (p) => {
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
    const visible = q => free(q) && segmentSafe(w, p, point(q), device, time, margin, dynamic);
    if (refined) return candidates.filter(visible);
    const first = candidates.find(visible);
    return first ? [first] : [];
  };
  const sources = anchors(start), targets = anchors(goal);
  if (!sources.length || !targets.length)
    return {
      ok: false,
      error: "当前栅格未找到可安全连接的端点；请检查局部净距或调整坐标。",
      canRefine: true,
      expanded: 0,
    };
  const targetIds = new Set(targets.map(id));
  const heap = new MinHeap(),
    cost = new Map(),
    parent = new Map(),
    closed = new Set();
  const dirs = [];
  for (let x = -1; x <= 1; x++)
    for (let y = drone ? -1 : 0; y <= (drone ? 1 : 0); y++)
      for (let z = -1; z <= 1; z++) if (x || y || z)
        dirs.push({ delta: [x, y, z], length: Math.hypot(x, y, z) * res });
  const g = targets[0];
  // In the multiconnector graph an admissible lower bound is Euclidean distance
  // to the physical destination. The goal's terminal edge has that exact cost.
  const estimate = refined ? c => norm(point(c), goal) : c => heuristic === 'euclidean'
    ? norm(point(c), point(g)) : gridHeuristic(c, g, res);
  for (const source of sources) {
    const k = id(source), entryCost = refined ? norm(start, point(source)) : 0;
    cost.set(k, entryCost); heap.push({k,f:entryCost+estimate(source)});
  }
  let expanded = 0;
  while (heap.length && expanded < budget) {
    const { k } = heap.pop();
    if (closed.has(k)) continue;
    closed.add(k);
    expanded++;
    if (targetIds.has(k)) {
      let k2 = k,
        raw = [];
      while (k2 !== undefined) {
        raw.push(point(decode(k2)));
        k2 = parent.get(k2);
      }
      raw.reverse();
      const gridLength = refined ? Math.max(0,cost.get(k) - norm(start,raw[0])) : cost.get(k);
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
        gridLength,
        expanded,
      };
    }
    const c = decode(k), currentPoint = point(c);
    for (const { delta: d, length: stepLength } of dirs) {
      const n = c.map((v, i) => v + d[i]);
      if (
        n[0] < 0 ||
        n[0] >= nx ||
        n[1] < 0 ||
        n[1] >= ny ||
        n[2] < 0 ||
        n[2] >= nz
      )
        continue;
      const nk = id(n), v = cost.get(k) + stepLength;
      // A non-improving candidate cannot change the frontier or its parent.
      // Prune before collision work, retaining the original strict comparison
      // (including floating-point ties) and closed-node handling unchanged.
      if (!(v < (cost.get(nk) ?? Infinity)) || !free(n)) continue;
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
        !segmentSafe(w, currentPoint, point(n), device, time, margin, dynamic)
      )
        continue;
      cost.set(nk, v);
      parent.set(nk, k);
      heap.push({ k: nk, f: v + estimate(n) });
    }
  }
  return {
    ok: false,
    error:
      expanded >= budget
        ? "达到搜索上限；请降低地图分辨率或减少障碍。"
        : "当前栅格未找到满足设备包络的路径。",
    canRefine: true,
    expanded,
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

/** Replay forward/reverse controls from the actual incoming yaw. The chord
 * deviation bounds the entire arc, including the gaps between returned poses. */
export function measureVehicleControls(world, start, heading, controls, goal) {
  if (world.dynamic?.enabled) return null;
  const path_m=[start.slice()], controlEndpoints=[start.slice()];
  let minimum_m=Infinity, length_m=0, bottleneck=null;
  const add=(point,deviation)=>{
    const from=path_m.at(-1),proxy={obstacleIndex:null};
    const gap=sweptClearance(world,from,point,'car',0,0,deviation,proxy);
    if (gap<minimum_m) {
      minimum_m=gap;bottleneck={from_m:from,to_m:point,arcBound_m:deviation,proxy};
    }
    path_m.push(point);
  };
  for (const c of controls) {
    const count=Math.max(1,Math.ceil(c.distance/.2)),step=c.distance/count;
    const deviation=Math.abs(Math.tan(c.steer)/DEVICES.car.wheelbase)*step*step/8;
    for (let i=0;i<count;i++) {
      const out=bicycle(path_m.at(-1),heading,c.sign,c.steer,step);
      add(out.pos,deviation);
      heading=out.heading;
    }
    length_m+=c.distance;controlEndpoints.push(path_m.at(-1));
  }
  if (path_m.length===1) add(start.slice(),0);
  if (norm(path_m.at(-1),goal)>1e-6 || !Number.isFinite(minimum_m)) return null;
  return {path_m,minimum_m,length_m,bottleneck,endHeading_rad:heading,controlEndpoints};
}

export function composeVehicleViaStart(outwardControls,departure) {
  const back=[...outwardControls].reverse().map(c=>({...c,sign:-c.sign}));
  const controls=[...back,...departure.controls];
  return {ok:true,controls,length:controls.reduce((n,c)=>n+c.distance,0)};
}

// Many simulation ticks can consume one control. Accumulate signed work on the
// same curvature, cancelling exact retraces so repeated backtracking stays small.
function rememberVehicleMotion(controls,c,travel) {
  if (!(travel>0)) return;
  const previous=controls.at(-1);
  if (previous?.steer!==c.steer) {controls.push({sign:c.sign,steer:c.steer,distance:travel});return;}
  const signed=previous.sign*previous.distance+c.sign*travel;
  if (Math.abs(signed)<=1e-12) controls.pop();
  else {previous.sign=Math.sign(signed);previous.distance=Math.abs(signed);}
}

// A constant-curvature terminal arc to a point with free final yaw. In the
// current vehicle frame, k = 2*lateral/chord². Signed length allows reversing.
function vehicleDockingArc(world, state, goal, margin, time) {
  const dx = goal[0]-state.p[0], dz = goal[2]-state.p[2];
  const chord = Math.hypot(dx,dz);
  if (chord > 4.2 || Math.abs(goal[1]-state.p[1]) > 1e-6) return null;
  if (chord <= 1e-8) return {end:state.p.slice(),control:null};
  const cos = Math.cos(state.h), sin = Math.sin(state.h);
  const along = dx*cos + dz*sin, lateral = -dx*sin + dz*cos;
  const curvature = 2*lateral/(chord*chord);
  const steer = Math.atan(DEVICES.car.wheelbase * curvature);
  if (Math.abs(steer) > DEVICES.car.maxSteer) return null;
  // Prefer the short arc. A long loop would not be a useful docking approach.
  const turn = wrap(2*Math.atan2(lateral,along));
  if (Math.abs(turn) > Math.PI/2) return null;
  const length = Math.abs(curvature) < 1e-9 ? along : turn/curvature;
  const distance = Math.abs(length), sign = Math.sign(length);
  const pieces = Math.max(1, Math.ceil(distance/.2));
  const segment = distance/pieces;
  const arcDeviation = Math.abs(curvature)*segment*segment/8;
  let previous = state.p;
  for (let j=1;j<=pieces;j++) {
    const end = bicycle(state.p,state.h,sign,steer,j*segment).pos;
    if (!segmentSafe(world,previous,end,"car",time,margin+arcDeviation,true)) return null;
    previous = end;
  }
  if (norm(previous,goal)>1e-6) return null;
  return {end:previous,control:{sign,steer,distance}};
}

/** Hybrid search expands feasible forward/reverse bicycle arcs, not free-heading grid hops. */
export function planVehicle(
  w,
  start,
  goal,
  { heading = 0, margin = 0.12, time = 0, maxExpanded = 35000 } = {},
) {
  const t0 = performance.now(),
    step = 1.4,
    res = 0.65,
    bins = 32,
    max = DEVICES.car.maxSteer;
  if (clearance(w,start,"car",time) < margin || clearance(w,goal,"car",time) < margin || Math.abs(start[1]-goal[1])>1e-6)
    return {ok:false,error:"车辆起终点净距不足或不在同一行驶平面",expanded:0,ms:performance.now()-t0};
  const direct = vehicleDockingArc(w,{p:start,h:heading},goal,margin,time);
  if (direct) {
    const c = direct.control;
    return {ok:true,path:c ? [start.slice(),direct.end] : [start.slice()],controls:c?[c]:[],
      length:c?.distance ?? 0,gridLength:c ? c.distance*(c.sign < 0 ? 1.2 : 1)+Math.abs(c.steer)*.05 : 0,
      expanded:0,ms:performance.now()-t0,goalTolerance:1e-6};
  }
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
  const limit = Number.isFinite(maxExpanded) ? clamp(Math.floor(maxExpanded), 0, 35000) : 35000;
  while (heap.length && expanded < limit) {
    const { i } = heap.pop(),
      n = nodes[i];
    if (n.g > (best.get(key(n.p, n.h)) ?? Infinity) + 1e-8) continue;
    expanded++;
    const docking = vehicleDockingArc(w,n,goal,margin,time);
    if (docking) {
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
      if (docking.control) {
        controls.push(docking.control);
        path.push(docking.end);
      }
      return {
        ok: true,
        path,
        controls,
        length: controls.reduce((sum,c)=>sum+c.distance,0),
        gridLength: n.g + (docking.control ? docking.control.distance*(docking.control.sign < 0 ? 1.2 : 1) + Math.abs(docking.control.steer)*.05 : 0),
        expanded,
        ms: performance.now() - t0,
        goalTolerance: 1e-6,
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
    searchStop: heap.length ? "budget" : "frontier-exhausted",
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
  const indices = new Map(goals.map((g, i) => [g.id, i]));
  const prerequisites = goals.map(g => (g.after || []).reduce((mask, id) =>
    mask | (indices.has(id) ? 1 << indices.get(id) : 0), 0));
  for (let j = 0; j < n; j++)
    if (!prerequisites[j]) dp.set(key(1 << j, j), cost[0][j + 1]);
  for (let mask = 1; mask < 1 << n; mask++)
    for (let j = 0; j < n; j++) {
      const k = key(mask, j),
        v = dp.get(k);
      if (v === undefined) continue;
      for (let q = 0; q < n; q++)
        if (!(mask & (1 << q)) && (mask & prerequisites[q]) === prerequisites[q]) {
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
// For long shared pedestrian aisles, a stopped differential-drive robot can still
// be struck. Compare rest-to-rest trajectories on the original path and at both
// sides of the known pedestrian track, including every wait and the station dwell.
function corridorPose(s, time) {
  if (time <= s.depart) {
    const u = s.turn ? clamp((time-s.start)/s.turn,0,1) : 1;
    return {pos:s.a, heading:wrap(s.initial+s.angle*u), speed:0, travel:0};
  }
  const t = clamp(time-s.depart,0,s.duration), left = s.duration-t;
  const speed = Math.min(s.peak,s.accel*t,s.accel*left);
  let travel = s.length-.5*s.accel*left*left;
  if (t < s.ramp) travel = .5*s.accel*t*t;
  else if (left >= s.ramp) travel = s.peak*(t-.5*s.ramp);
  const pos = s.a.map((v,i)=>v+(s.b[i]-v)*travel/s.length);
  return {pos,heading:wrap(s.initial+s.angle),speed,travel};
}

function planSharedAisle(m, goal, nominal) {
  const w=m.world;
  if (w.device!=='robot' || !w.dynamic.enabled) return null;
  const spec=DEVICES.robot, origin=m.pos, end=goal.pos, track=dynamicAt(w,0);
  const span=w.dynamic.route?.span ?? w.size[0]*.26;
  const radius=w.dynamic.radius+spec.radius+m.margin;
  const overlap=Math.min(Math.max(origin[0],end[0]),track[0]+span)-Math.max(Math.min(origin[0],end[0]),track[0]-span);
  // Only prolonged longitudinal exposure needs this controller; transversal
  // crossings keep their existing dispatcher and local motion controller.
  if (overlap<2*radius || Math.abs(origin[2]-track[2])>radius || Math.abs(end[2]-track[2])>3*radius) return null;
  const reserve=serviceTimeFor(w,goal.id)+.1;
  const clearance=m.margin+.003; // cover quantization to the next execution tick
  const candidates=[nominal?.ok ? nominal.path : [origin,end]];
  for (const side of [-1,1]) {
    const z=track[2]+side*(radius+.12);
    candidates.push([origin,[origin[0],origin[1],z],[end[0],end[1],z],end]);
    // Near a turning end, stepping outward along the aisle first can buy the
    // time needed to rotate safely into the side lane.
    const outward=track[0]+(origin[0]>=track[0]?1:-1)*(span+radius+.12);
    if (Math.abs(outward-origin[0])<=3*radius) {
      candidates.push([origin,[outward,origin[1],origin[2]],[outward,origin[1],z],[end[0],end[1],z],end]);
    }
  }
  let best=null, attempts=0;
  for (const route of candidates) {
    const points=route.filter((p,i)=>!i || norm(p,route[i-1])>=1e-8);
    const steps=[];
    const cutoff=attempts+512;
    let clock=m.t, heading=m.heading, length=0;
    for(let i=1;i<points.length;i++) {
      const a=points[i-1], b=points[i], d=norm(a,b);
      if (!segmentSafe(w,a,b,'robot',clock,clearance,false)) break;
      const angle=wrap(Math.atan2(b[2]-a[2],b[0]-a[0])-heading);
      const turn=Math.abs(angle)/spec.turnRate, accel=spec.accel;
      const peak=Math.min(spec.maxSpeed*m.speedScale,speedLimitAlong(w,a,b),Math.sqrt(d*accel));
      const ramp=peak/accel, duration=d/peak+ramp;
      const s={a,b,length:d,initial:heading,angle,start:clock,turn,depart:0,peak,accel,ramp,duration,end:0};
      let found=false;
      for (let delay=0; delay<=40 && !found && attempts<cutoff; delay+=.25) {
        attempts++;
        s.depart=clock+turn+delay;
        s.end=s.depart+duration;
        // A later departure cannot restore a hold already invalidated.
        if (actorIntervalClearance(w,a,a,clock,turn+delay)<clearance) break;
        if (i===points.length-1 && actorIntervalClearance(w,b,b,s.end,reserve)<clearance) continue;
        const pieces=Math.ceil(duration/.2);
        found=true;
        for (let k=0;k<pieces;k++) {
          const start=s.depart+k*duration/pieces, stop=s.depart+(k+1)*duration/pieces;
          const from=corridorPose(s,start).pos, to=corridorPose(s,stop).pos;
          if (actorIntervalClearance(w,from,to,start,stop-start)<clearance) {found=false;break;}
        }
      }
      if (!found) break;
      steps.push(s); length+=d; clock=s.end; heading=wrap(heading+angle);
    }
    if (steps.length && norm(steps.at(-1).b,end)<1e-8 && (!best || clock<best.end)) {
      best={steps,length,end:clock,path:[origin,...steps.map(s=>s.b)]};
    }
  }
  return {best,attempts};
}

export class Mission {
  constructor(
    world,
    { speed = 1, margin = 0.12, ordering = "exact", model = null, arrivalTolerance_m = .1 } = {},
  ) {
    this.world = world;
    this.speedScale = clamp(speed, 0.25, 1.5);
    this.margin = margin;
    if (!Number.isFinite(arrivalTolerance_m) || arrivalTolerance_m < .005 || arrivalTolerance_m > .1)
      throw new RangeError("移动平台到站容差须为 5–100 mm 的有限数值");
    this.arrivalTolerance_m = arrivalTolerance_m;
    this.ordering = ordering;
    this.carOriginControls = world.device==='car' && ordering==='listed' && !world.dynamic.enabled ? [] : null;
    this.model = model;
    this.pos = world.start.slice();
    this.heading = 0;
    this.speed = 0;
    this.t = 0;
    this.status = "ready";
    this.completed = [];
    this.stationObservations = [];
    this.handovers = [];
    this.previousHandover = {t:0, pos:world.start.slice(), distance:0, service:0};
    this.remaining = world.goals.map((g) => ({ ...g, pos: g.pos.slice() }));
    this.path = [];
    this.route = [];
    this.index = 1;
    this.distance = 0;
    this.replans = 0;
    this.safetyStops = 0;
    this.collisions = 0;
    this.clearanceEpisodes = world.device === 'arm' ? null : [];
    this.clearanceWitness = {};
    this.minClearance = Infinity;
    this.minSweptClearance = Infinity;
    this.serviceTime_s = 0;
    this.waitTime_s = 0;
    this.dispatchWait_s = 0;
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
    const firstPickup = world.device === "arm" ? world.goals.find(g => armAction(g) === "pick") : null;
    this.payloadPosition = firstPickup ? firstPickup.pos.map((v, i) => v - (i === 1 ? 0.08 : 0)) : null;
    this.armPhaseName = "";
    this.planMS = 0;
    this.expanded = 0;
    if (world.device === "arm") this.pos = armFK(this.joints);
  }
  event(kind, text, evidence) {
    this.log.push({ t: +this.t.toFixed(2), kind, text, ...(evidence ? {evidence} : {}) });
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
        armAction(this.target) === "pick"
          ? "闭合夹爪 / 理想附着"
          : armAction(this.target) === "place"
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
    const selectable = this.ordering === "listed" ? this.remaining.slice(0,1) : this.remaining;
    let candidates = selectable.filter(g => !g.after || g.after.every(id => this.completed.includes(id))).map((g) => ({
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
    const unverifiedAisles = new Set();
    for (const c of candidates) {
      let p = c.plan || solve(c.g);
      if (!c.plan) {
        this.planMS += p.ms;
        this.expanded += p.expanded;
      }
      if (!p.ok && this.carOriginControls?.length && !this.world.dynamic.enabled) {
        const started=performance.now();
        const departure=planVehicle(this.world,this.world.start,c.g.pos,{heading:0,margin:this.margin,maxExpanded:8000});
        this.expanded+=departure.expanded;
        if (departure.ok) {
          const candidate=composeVehicleViaStart(this.carOriginControls,departure);
          const checked=measureVehicleControls(this.world,this.pos,this.heading,candidate.controls,c.g.pos);
          if (checked && checked.minimum_m>=this.margin-1e-10) {
            p={...candidate,path:checked.controlEndpoints,expanded:p.expanded+departure.expanded};
            this.event('plan',c.g.id+' · 沿已执行控制倒回起点后接续');
          }
        }
        this.planMS+=performance.now()-started;
      }
      const aisleStarted=performance.now();
      const aisle=planSharedAisle(this,c.g,p);
      if (aisle) {
        this.aisleChecks=(this.aisleChecks ?? 0)+aisle.attempts;
        this.planMS+=performance.now()-aisleStarted;
        if (!aisle.best) {unverifiedAisles.add(c.g.id);continue;}
        const plan=aisle.best;
        this.aisleMotion={steps:plan.steps,at:0,previousTravel:0};
        this.path=plan.path;this.route=this.path;this.index=1;this.target=c.g;this.status='running';
        this.dispatchWaitBegan=undefined;
        this.event('plan',c.g.id+' · 已校核人机共用通道的行驶、转向和等待时窗。',
          {kind:'shared-aisle',goalId:c.g.id,arrival_s:plan.end,path_m:plan.path,departure_s:plan.steps.map(s=>s.depart),windowChecks:aisle.attempts});
        return true;
      }
      if (p.ok) {
        const seconds=serviceTimeFor(this.world,c.g.id);
        if(seconds>0 && this.world.dynamic.enabled && this.world.device!=='car') {
          const delay=this.dispatchWindow(c.g,p.length,seconds);
          if(delay>0) return this.waitForDispatch(c.g,delay);
        }
        this.dispatchWaitBegan=undefined;
        this.target = c.g;
        this.path = p.path;
        this.openingRoute = Boolean(p.connectorChecks);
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
    // A temporarily occupied endpoint can invalidate every frozen-time plan.
    // Only wait when the route exists without the actor and the whole hold at
    // the current position is clear. Recompute the real plan at departure.
    if (this.world.dynamic.enabled && ['robot','drone'].includes(this.world.device)) {
      for(const {g} of candidates){
        if (unverifiedAisles.has(g.id)) continue;
        const nominal=planPath(this.world,this.pos,g.pos,{margin:this.margin,dynamic:false});
        this.planMS+=nominal.ms;this.expanded+=nominal.expanded;
        if(!nominal.ok) continue;
        const occupied=clearance(this.world,g.pos,this.world.device,this.t)<this.margin;
        const delay=this.dispatchWindow(g,nominal.length,serviceTimeFor(this.world,g.id),occupied?null:nominal.path);
        if(delay>0) return this.waitForDispatch(g,delay);
      }
    }
    this.status = "blocked";
    this.speed = 0;
    if (unverifiedAisles.size) {
      const id=[...unverifiedAisles][0];
      this.target=this.remaining.find(g=>g.id===id);
      this.event('error',id+' · 共用通道在直行和两侧让行候选中无可验证的连续时窗，停在当前位置。',{kind:'aisle-window-unverified',goalIds:[...unverifiedAisles]});
      return false;
    }
    this.event(
      "error",
      this.remaining.some(g => g.after?.length)
        ? "当前允许执行的工序无法到达；请检查移动障碍、间距及未完成的前置任务。"
        : "所有剩余任务点当前不可达；可关闭动态障碍或调整间距再重置。",
    );
    return false;
  }
  dispatchWindow(goal, pathLength, seconds, blockedPath = null) {
    const spec=DEVICES[this.world.device], vmax=spec.maxSpeed*this.speedScale;
    const cruise=Math.min(vmax,Math.sqrt(pathLength*spec.accel));
    // Timing is a proposal based on a rest-to-rest leg. Turns, replans and zones
    // can alter the arrival; service admission always checks the actual clock.
    const travel=cruise ? pathLength/cruise+cruise/spec.accel : 0;
    const horizon=seconds>0 ? travel+seconds+.1 : .1;
    const required=this.margin+(seconds>0 ? this.arrivalTolerance_m : 0);
    const gap=(p,at,dt)=>actorIntervalClearance(this.world,p,p,at,dt);
    const available=delay=>{
      if(gap(goal.pos,this.t+delay,horizon+.05)<required) return false;
      // For a blocked frozen-time plan, wait for a snapshot in which the actor
      // also clears every segment of a concrete static route, including interior gates.
      return !blockedPath || blockedPath.every((p,i)=>!i ||
        actorIntervalClearance(this.world,blockedPath[i-1],p,this.t+delay,.05)>=this.margin);
    };
    if(available(0)) return 0;
    for(let delay=.25;delay<=60;delay+=.25){
      // Reserve one maximum integration step for crossing the proposed deadline.
      if(gap(this.pos,this.t,delay+.05)<this.margin) break;
      if(available(delay)) return delay;
    }
    return null;
  }
  waitForDispatch(goal, delay) {
    if (this.dispatchWaitBegan===undefined) this.dispatchWaitBegan=this.t;
    if (this.t+delay-this.dispatchWaitBegan>60+1e-9) {
      this.speed=0;this.status='blocked';
      this.event('error','连续 60 s 让行预算内仍未确认可发车时间，保留当前工序。');
      return false;
    }
    this.target=goal;
    this.path=[];this.route=[];this.controls=null;this.speed=0;this.linearVelocity=0;
    this.dispatchAt=this.t+delay;
    this.status='running';this.operationPhase='dispatch-wait';
    const holdMinimum_m=actorIntervalClearance(this.world,this.pos,this.pos,this.t,delay+.05);
    this.event('wait',goal.id+' · 当前站位可停驻，等待人员让行至 '+this.dispatchAt.toFixed(2)+' s 后重检路线。',
      {model:'sinusoidal-dispatch-window-v1',goalId:goal.id,holdFrom_m:this.pos.slice(),release_s:this.dispatchAt,
        holdActorMinimum_m:holdMinimum_m,requiredMargin_m:this.margin});
    return true;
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
    if (this.status === "ready") {
      if (this.world.device!=='arm') this.record();
      if (this.world.device!=='arm' && this.minClearance<this.margin-1e-12) {
        this.status='blocked';
        this.event('error','初始位置的实测包络净距低于工单要求，未开始行驶。',
          {kind:'initial-clearance',minimum_m:this.minClearance,required_m:this.margin,proxy:{...this.clearanceWitness}});
        return false;
      }
      return this.plan();
    }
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
          this.observeStation("tool-hold");
          if (armAction(this.target) === "pick") {
            this.gripperClosed = true;
            this.carrying = true;
            this.payloadPosition = p.map((v, i) => v - (i === 1 ? 0.08 : 0));
            this.event("attach", "零件按末端位置理想附着；无接触力求解");
          } else if (armAction(this.target) === "place") {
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
    if (this.operationPhase === 'dispatch-wait') {
      this.record();
      if (this.t+1e-10>=this.dispatchAt) {
        this.operationPhase='transit'; this.dispatchAt=null;
        this.plan();
      }
      return;
    }
    if (this.operationPhase === 'service') {
      if (actorIntervalClearance(this.world,this.pos,this.pos,this.t-dt,dt)<this.margin) {
        this.status='blocked';this.speed=0;
        this.event('error',this.target.id+' · 驻站时段净距未通过，停止工序计时。');
        this.record();return;
      }
      const elapsed = Math.min(dt, this.serviceRemaining_s);
      this.serviceRemaining_s = Math.max(0, this.serviceRemaining_s - elapsed);
      this.serviceTime_s += elapsed;
      this.speed = 0;
      this.linearVelocity = 0;
      this.record();
      if (this.serviceRemaining_s < 1e-8) this.finishTask();
      return;
    }
    if (this.aisleMotion) {
      const motion=this.aisleMotion;
      let advance=0, pose;
      while (motion.at<motion.steps.length) {
        const step=motion.steps[motion.at];
        pose=corridorPose(step,this.t);
        advance+=pose.travel-motion.previousTravel;
        motion.previousTravel=pose.travel;
        if (this.t<step.end) break;
        motion.at++;motion.previousTravel=0;
      }
      const finished=motion.at===motion.steps.length;
      if (!sweptSegmentSafe(this.world,this.pos,pose.pos,'robot',this.t-dt,dt,this.margin)) {
        this.speed=0;this.linearVelocity=0;this.status='blocked';this.aisleMotion=null;
        this.event('error','共用通道执行位置未通过本步净距复核，停止工单。',{kind:'aisle-step-interlock',goalId:this.target.id});
        this.record();return;
      }
      this.pos=pose.pos.slice();this.heading=pose.heading;this.speed=pose.speed;this.linearVelocity=pose.speed;
      this.distance+=advance;this.index=Math.min(motion.at+1,this.path.length-1);this.record();
      if (finished) {this.aisleMotion=null;this.arrive();}
      return;
    }
    const spec = DEVICES[this.world.device];
    if (this.world.device === "car" && this.controls) {
      if (this.gearStopPending) {
        this.speed=Math.max(0,this.speed-spec.accel*dt);
        this.linearVelocity=0;
        if (this.speed===0) {
          this.gearStopPending=false;
          this.event('gear_stop','车辆静止，切换前进／倒车方向');
        }
        this.record(); return;
      }
      const c = this.controls[this.controlIndex];
      if (!c) {
        this.speed = Math.max(0, this.speed - spec.accel * dt);
        if (this.speed === 0) this.arrive();
        this.record();
        return;
      }
      const left = c.distance - this.controlProgress,
        last = this.controlIndex === this.controls.length - 1;
      let gearLimit=Infinity;
      if (this.ordering==='listed') {
        let toStop=left;
        const maxLook=spec.maxSpeed**2*this.speedScale**2/(2*spec.accel)+spec.maxSpeed*this.speedScale*dt;
        for (let i=this.controlIndex+1;i<this.controls.length && toStop<maxLook;i++) {
          if (this.controls[i].sign!==c.sign) break;
          toStop+=this.controls[i].distance;
        }
        // One tick at the chosen speed plus its continuous braking distance
        // must fit before the next direction change (or the last station).
        const aDt=spec.accel*dt;
        gearLimit=2*spec.accel*toStop/(Math.hypot(aDt,Math.sqrt(2*spec.accel*toStop))+aDt);
      }
      const desired = Math.min(
        gearLimit, spec.maxSpeed * this.speedScale,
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
      if (this.carOriginControls) rememberVehicleMotion(this.carOriginControls,c,travel);
      this.pos = out.pos;
      this.heading = out.heading;
      this.minClearance = Math.min(
        this.minClearance,
        clearance(this.world, this.pos, "car", this.t),
      );
      if (c.distance - this.controlProgress < 1e-8) {
        const next=this.controls[this.controlIndex+1];
        if (this.ordering==='listed' && next && next.sign!==c.sign) this.gearStopPending=true;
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
    const precisionMode = this.arrivalTolerance_m < .1 &&
      (this.world.device === "robot" || this.world.device === "drone");
    const lastIndex = this.path.length - 1;
    const cruiseTolerance = this.world.device === "car" ? .7 : .1;
    const tolerance = this.index < lastIndex && this.openingRoute ? .001 :
      this.index === lastIndex && precisionMode ? this.arrivalTolerance_m : cruiseTolerance;
    if (
      norm(this.pos, next) < tolerance &&
      ((this.index < lastIndex && !this.openingRoute) || this.speed <= spec.accel * dt)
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
    const isLast = this.index === this.path.length - 1;
    // A normal 100 mm corner cut can consume a narrow aperture's entire spare
    // clearance. Brake at each certified mouth before turning onto the next leg.
    const preciseStop = isLast ? (precisionMode ? this.arrivalTolerance_m : 0) : (this.openingRoute ? .001 : 0);
    const remaining = Math.max(0, distance - (preciseStop ? preciseStop*.3 : isLast ? cruiseTolerance : .03));
    const allowance = preciseStop ? spec.accel*dt : 0;
    let desired = Math.min(
      spec.maxSpeed * this.speedScale,
      brakingSpeedLimit(this.world, this.pos, this.path.slice(this.index), spec.accel, dt),
      Math.sqrt(allowance*allowance + 2*spec.accel*remaining) - allowance,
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
        inRange = actor && Math.hypot(this.pos[0]-actor[0],this.pos[2]-actor[2])<6,
        // The 2.7 s cruising rollout intentionally leaves 100 mm. Use the
        // final pose controller when the whole local approach segment is clear
        // of the actor throughout that same horizon, including the margin.
        precisionCorridor = inRange && preciseStop && distance<.5 &&
          actorIntervalClearance(this.world,this.pos,next,this.t-dt,2.7)>=this.margin+.04,
        near = inRange && !precisionCorridor;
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
              { margin: this.margin, speedScale: this.speedScale, speedCap: this.world.operations || preciseStop ? desired : Infinity },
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
        const turnThreshold = this.openingRoute ? spec.turnRate * dt : .7;
        if (Math.abs(error) > turnThreshold) desired = 0;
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
      p = distance > 0 ? this.pos.map((v, i) => v + ((next[i] - v) * step) / distance) : this.pos.slice();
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
          this.openingRoute = Boolean(result.connectorChecks);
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
  observeStation(phase) {
    this.stationObservations.push({goalId:this.target.id,time_s:this.t,phase,position_m:this.pos.slice()});
  }
  arrive() {
    if (this.arrivalTolerance_m < .1 && ["robot","drone"].includes(this.world.device) &&
        norm(this.pos,this.target.pos) > this.arrivalTolerance_m) {
      this.status = "blocked"; this.speed = 0; this.linearVelocity = 0;
      this.event("error","路径已终止，但实测位置未达到本站到站容差。");
      this.record(); return;
    }
    this.observeStation("station-arrival");
    const seconds = serviceTimeFor(this.world, this.target.id);
    if (seconds > 0) {
      const gap=actorIntervalClearance(this.world,this.pos,this.pos,this.t,seconds);
      if (gap < this.margin) {
        this.status='blocked';this.speed=0;this.linearVelocity=0;
        this.event('error',this.target.id+' · 未来 '+seconds.toFixed(2)+' s 驻站作业受人员路线影响，预计最低净距 '+gap.toFixed(3)+' m，未开始作业。');
        this.record();return;
      }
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
  measuredHandover(goal, complete) {
    const start=this.previousHandover;
    const observation=this.stationObservations.findLast(o=>o.goalId===goal.id && o.phase==='station-arrival');
    return {fromId:this.completed.at(-1) ?? null, toId:goal.id, start_s:start.t,
      arrival_s:observation?.time_s ?? null, end_s:this.t, complete, start_m:start.pos.slice(), end_m:this.pos.slice(),
      length_m:this.distance-start.distance, served_s:this.serviceTime_s-start.service};
  }
  finishTask() {
    if (this.world.device!=="arm") {
      this.handovers.push(this.measuredHandover(this.target,true));
      this.previousHandover={t:this.t,pos:this.pos.slice(),distance:this.distance,service:this.serviceTime_s};
    }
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
      const from = this.stepFrom ?? this.pos, start = this.stepFrom ? this.stepTime : this.t;
      const c = sweptClearance(this.world, from, this.pos, this.world.device, start,
        this.stepFrom ? this.stepDuration : 0, this.stepArcDeviation || 0, this.clearanceWitness);
      this.minClearance = Math.min(this.minClearance, c);
      this.minSweptClearance = Math.min(this.minSweptClearance, c);
      const dt = this.lastRecordedTime === this.t ? 0 : this.stepDuration || 0;
      this.lastRecordedTime = this.t;
      if (this.speed < 1e-6 && ['transit','dispatch-wait'].includes(this.operationPhase)) this.waitTime_s += dt;
      if (this.operationPhase==='dispatch-wait') this.dispatchWait_s+=dt;
      const violating = this.speed > speedLimitAlong(this.world, this.stepFrom || this.pos, this.pos) + 1e-6;
      if (violating) { this.zoneViolationTime_s += dt; if (!this.inZoneViolation) this.zoneViolationCount++; }
      this.inZoneViolation = violating;
      if (c < 0) {
        if (!this.inCollision) {
          this.event("collision", "连续包络检查发现重叠或保守风险；此回合不能计为安全成功");
          this.collisions++;
          this.clearanceEpisodes.push({start_s: start, nextNonnegativeStepEnd_s: null});
        }
        // Bounds enclose checked simulation steps; an instant of physical contact
        // cannot be inferred from the conservative sweep. Capture the limiting step.
        const episode = this.clearanceEpisodes.at(-1);
        episode.end_s = this.t;
        if (episode.minimum_m === undefined || c < episode.minimum_m) {
          episode.minimum_m = c;
          episode.worstFrom_s = start;
          episode.worstTo_s = this.t;
          episode.from_m = from.slice();
          episode.to_m = this.pos.slice();
          episode.targetId = this.target?.id ?? null;
          episode.proxy = {...this.clearanceWitness};
        }
        this.inCollision = true;
      } else if (this.inCollision) {
        this.clearanceEpisodes.at(-1).nextNonnegativeStepEnd_s = this.t;
        this.inCollision = false;
      }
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
            ? this.payloadPosition?.slice()
            : undefined,
      });
  }
  export() {
    return {
      schema: "relverify3d.mission.v3",
      world: this.world,
      configuration: {
        speed: this.speedScale,
        arrivalTolerance_m: this.arrivalTolerance_m,
        margin: this.margin,
        ordering: this.ordering,
        model: this.ordering === "learned" ? "cost-model.v1" : null,
      },
      result: {
        ...(this.world.device==='arm' ? {} : {handovers:this.target && !this.completed.includes(this.target.id)
          ? [...this.handovers,this.measuredHandover(this.target,false)] : this.handovers.slice()}),
        metricVersion: METRIC_VERSION,
        aisleWindowChecks: this.aisleChecks ?? 0,
        controllerVersion: this.aisleChecks!==undefined ? 'timed-shared-aisle-v1' : this.world.dynamic.enabled && ['robot','drone'].includes(this.world.device)
          ? 'timed-mobile-control-v2' : this.world.operations ? 'predictive-industrial-v1' : 'continuous-legacy-control-v1',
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
        dispatchWait_s: this.dispatchWait_s,
        zoneViolationTime_s: this.zoneViolationTime_s,
        zoneViolationCount: this.zoneViolationCount,
        emergencyStops: this.world.device === 'arm' ? null : this.emergencyStops,
        minSweptClearance: Number.isFinite(this.minSweptClearance) ? this.minSweptClearance : null,
      },
      clearanceEpisodes: this.clearanceEpisodes,
      stationObservations: this.stationObservations,
      events: this.log,
      telemetry: this.telemetry,
      limitations: [
        "Deterministic kinematic simulator; no hardware controller",
        "Geometry known to planner; dynamic actor position available",
        "Speed-zone braking envelope uses known path geometry; last-resort interlock is an ideal stop, not a physical braking guarantee",
        "Continuous moving-actor clearance uses a conservative analytic sinusoidal chord-error bound",
        "Minimum clearance is a conservative swept lower bound; collision events include conservative overlap risk rather than contact-force measurements",
        "Vehicle routes use bounded-curvature forward/reverse arcs and validate the terminal position; terminal yaw is free",
        "Arm staged approach/grip/transfer/release uses ideal kinematic attachment without contact dynamics",
        "MLP predicts grid path cost only on BARN distribution",
      ],
    };
  }
}
