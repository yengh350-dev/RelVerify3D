import { clearance, planPath, planVehicle, armIK, inspectActorRoute } from './mission-engine.js';
import { envelopeRadius, inspectEnvelope, barrierProof } from './route-envelope.js';
import { operationalSummary, serviceTimeFor } from './industrial-operations.js';

/** A static feasibility audit, not a prediction of dynamic mission success. */
export function inspectScene(world, { margin = 0.12, extraRadius_mm = 0 } = {}) {
  const checks = [], tasks = [];
  const add = (id, label, status, message) => checks.push({ id, label, status, message });
  const arm = world.device === 'arm';
  const startClearance = arm ? null : clearance(world, world.start, world.device, 0, false);
  if (!arm) add('start', '起点与包络', startClearance >= margin ? 'pass' : 'fail',
    `起点净间距 ${startClearance.toFixed(3)} m；要求 ${margin.toFixed(3)} m。`);
  // Every vehicle route starts at the recorded initial pose, matching Mission's
  // +X initial heading. It is a single-station witness, not a shared multi-stop tour.
  const staticWorld = {...world,dynamic:{...world.dynamic,enabled:false}};
  const vehicleWorld = world.device === 'car' ? staticWorld : null;
  if (!Number.isFinite(extraRadius_mm) || extraRadius_mm < 0 || extraRadius_mm > 1000 || (arm && extraRadius_mm > 0))
    throw new RangeError('额外包络半径须为 0 至 1000 mm，仅支持移动设备。');
  let envelopeExpanded = 0;
  const carNodeBudget = 8000;
  let expanded = 0, unverifiedGoalCount = 0;
  for (const [index,goal] of world.goals.entries()) {
    const gap = arm ? null : clearance(world, goal.pos, world.device, 0, false);
    let plan = null, status, message, routeSearch = null, staticReachable;
    const wall = !arm && gap >= margin && startClearance >= margin ? barrierProof(world,goal.pos,margin) : null;
    if (wall) {
      status = 'fail'; staticReachable = false;
      const section=wall.proxy ?? wall;
      const names=(wall.obstacles ?? [wall.proxy]).map(o=>o.id ?? ('#'+(o.obstacleIndex+1)));
      message = `设施 ${names.join('、')} 在 ${section.axis} = ${section.plane_m.toFixed(2)} m 的截面封住了该设备能使用的全部空间。`;
    } else if (vehicleWorld) {
      if (gap < margin || startClearance < margin) {
        status = 'fail'; staticReachable = false;
        message = `起点或目标净距不满足 ${margin.toFixed(3)} m；目标净距 ${gap.toFixed(3)} m。`;
      } else {
        const allowance = Math.floor((carNodeBudget-expanded)/(world.goals.length-index));
        plan = planVehicle(vehicleWorld,world.start,goal.pos,{heading:0,margin,maxExpanded:allowance});
        routeSearch = {method:'hybrid-a-star',maxExpanded:allowance,expanded:plan.expanded,
          startHeading_rad:0,stop:plan.ok?'arrived':plan.searchStop??'different-plane'};
        status = plan.ok ? 'pass' : 'info'; staticReachable = plan.ok ? true : null;
        
        message = plan.ok ? `从初始车头朝向 +X 到站的静态转向路径 ${plan.length.toFixed(2)} m；目标净距 ${gap.toFixed(3)} m。` :
          `目标净距 ${gap.toFixed(3)} m；${plan.searchStop==='budget'?'已用完该站搜索预算':plan.searchStop==='frontier-exhausted'?'离散搜索未找到路径':'目标与起点不在同一行驶平面'}，转弯可行性未证实。`;
      }
    } else {
      plan = arm ? {ok:!!armIK(goal.pos)} : planPath(world,world.start,goal.pos,{device:world.device,margin,dynamic:false});
      routeSearch = plan.search ?? null; staticReachable = plan.ok;
      status = plan.ok && (arm || gap >= margin) ? 'pass' : 'fail';
      if (arm) message = plan.ok ? '解析逆运动学可达；未检查连杆碰撞。' : '目标超出当前逆运动学范围。';
      else if (status === 'fail') message = plan.error || `净间距 ${gap.toFixed(3)} m 不满足要求。`;
      else {
        message = `起点至目标静态路径 ${plan.length.toFixed(2)} m；目标净间距 ${gap.toFixed(3)} m。`;
        if (routeSearch.method === 'refined-grid') message += `细化至 ${routeSearch.resolution_m.toFixed(3)} m 栅格后找到通路。`;
        if (routeSearch.method === 'opening-graph') message += '已连接连续狭口，逐段校核净距。';
        if (routeSearch.method === 'opening-centre') message += '通过两侧设施狭口中线，所有连接段均已校核。';
      }
    }
    if (!arm && !wall && !plan?.ok && gap >= margin && startClearance >= margin) {
      status = 'info'; staticReachable = null; unverifiedGoalCount++;
      if (!vehicleWorld) message = '起终点符合净距要求，当前搜索未建立连续通路。请复查通道或调整站位。';
    }
    const envelope = extraRadius_mm > 0 ? inspectEnvelope(staticWorld,goal.pos,plan,margin,extraRadius_mm,
      Math.floor((carNodeBudget-envelopeExpanded)/(world.goals.length-index))) : null;
    if (envelope) envelopeExpanded += envelope.expanded;
    expanded += plan?.expanded || 0;
    tasks.push({ ...(wall ? {geometryProof:wall} : {}), ...(envelope ? {envelope} : {}), routeSearch, id:goal.id, name:goal.name, clearance_m:gap, staticReachable,
      pathLength_m:plan?.ok && Number.isFinite(plan.length) ? plan.length : null,
      serviceSeconds:serviceTimeFor(world,goal.id), ...(goal.after ? {after:[...goal.after]} : {}), ...(goal.action ? {action:goal.action} : {}) });
    add(`goal-${goal.id}`,`${goal.id} · ${goal.name}`,status,message);
  }
  const actorRoute = inspectActorRoute(world);
  if (actorRoute) {
    const gap = actorRoute.minClearance_m;
    const {kind,id,obstacleIndex} = actorRoute.limiter;
    const limiting = kind === "boundary" ? "场地边界 "+id : "设施 "+(id ?? ("#"+(obstacleIndex+1)));
    add('actor-route', '人员路线校核', gap < -1e-12 ? 'fail' : 'pass',
      `全行程连续包络净距 ${gap.toFixed(3)} m；最近约束为${limiting}。最高 ${actorRoute.maxSpeed_mps.toFixed(2)} m/s。`);
  }
  add('rules', '作业规则', 'info', world.operations ?
    `${operationalSummary(world).speedZones} 个限速区、${operationalSummary(world).keepoutZones} 个全高度禁入区；当前任务作业共 ${operationalSummary(world).serviceSeconds} s。` :
    `几何基线下该任务要求作业 ${operationalSummary(world).serviceSeconds} s；区域限速与检修封闭未启用。`);
  add('fidelity', '模型边界', 'info', arm ?
    '机械臂仅运动学和理想夹持；未建模接触、载荷或自碰撞。' :
    '已知合成几何与运动学模型。没有真实传感器、摩擦、载荷或飞行动力学；静态可达不等于动态执行成功。');
  return { schema: 'relverify3d.preflight.v1', scene: world.kind, layout: world.layout, device: world.device,
    summary: operationalSummary(world), checks, tasks, expanded, actorRoute, unverifiedGoalCount,
    valid: !checks.some(c => c.status === 'fail'), startClearance_m: startClearance,
    envelopeRadius_m: envelopeRadius(world),
    ...(extraRadius_mm > 0 ? {envelopeCheck:{
      extraRadius_mm, baseMargin_m:margin, requiredClearance_m:margin+extraRadius_mm/1000,
      expanded:envelopeExpanded, basis:'static-radial-envelope-v1',
      status: tasks.some(t=>t.envelope.status==='blocked') ? 'blocked' :
        tasks.some(t=>t.envelope.status==='unverified') ? 'unverified' : 'verified',
    }} : {}),
    basis: '逐目标起点静态可达性 + 模型约束检查；不证明任务最优性、动态避碰或现实安全。' };
}
