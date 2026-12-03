// Replay the static plan in its own configuration space. Growing the radial
// envelope by d is equivalent to increasing its clearance requirement by d.
import { measureVehicleControls, clearance, DEVICES, norm, planPath, planVehicle, sweptClearance } from './mission-engine.js';

import { sectionBarrier } from './section-barrier.js';

const EPS = 1e-10;
export function envelopeRadius(world) {
  return world.device === 'robot' && world.kind === 'barn' ? .14 : DEVICES[world.device].radius;
}

// At the obstacle's centre plane, every admissible vehicle centre must be
// closer than the inflated radius. Test the most distant transverse corner,
// including vertical separation for a drone. Equality can still be feasible.
export function separatingFixture(world, goal, margin) {
  const inflated = envelopeRadius(world) + margin;
  for (const [index, o] of world.obstacles.entries()) {
    for (const axis of [0, 2]) {
      const plane = axis === 0 ? o.x : o.z;
      if ((world.start[axis] - plane) * (goal[axis] - plane) >= 0) continue;
      const half = world.size[axis === 0 ? 1 : 0] / 2 - inflated;
      const centre = axis === 0 ? o.z : o.x;
      const extent = (axis === 0 ? o.sz : o.sx) / 2;
      const transverse = Math.max(0, half + Math.abs(centre) - extent);
      const vertical = world.device === 'drone' ? Math.max(0, world.height - inflated - o.h) : 0;
      if (Math.hypot(transverse, vertical) < inflated - EPS)
        return {kind:'obstacle', id:o.id ?? null, obstacleIndex:index, axis:axis===0?'X':'Z', plane_m:plane};
    }
  }
  return null;
}

export function barrierProof(world, goal, margin) {
  const fixture=separatingFixture(world,goal,margin);
  return fixture ? {kind:'separating-fixture',proxy:fixture} : sectionBarrier(world,goal,margin);
}

export function endpointLimit(world, goal, margin) {
  for (const [at, p] of [['start',world.start], ['goal',goal]]) {
    const proxy = {};
    const gap = clearance(world,p,world.device,0,false,proxy);
    if (gap < margin - EPS) return {at, minimum_m:gap, position_m:p, proxy};
  }
  return null;
}

export function measureStaticPlan(world, goal, plan, startHeading_rad=0) {
  if (!plan?.ok) return null;
  if (world.dynamic?.enabled) world = {...world,dynamic:{...world.dynamic,enabled:false}};
  if (world.device==='car') {
    const checked=measureVehicleControls(world,world.start,startHeading_rad,plan.controls,goal);
    if (!checked) return null;
    const {controlEndpoints,...evidence}=checked;
    return evidence;
  }
  let minimum = Infinity, bottleneck;
  const path = [world.start.slice()];
  const add = (point, deviation = 0) => {
    const from = path.at(-1), proxy = {obstacleIndex:null};
    const gap = sweptClearance(world,from,point,world.device,0,0,deviation,proxy);
    if (gap < minimum) {
      minimum = gap;
      bottleneck = {from_m:from, to_m:point, proxy, arcBound_m:deviation};
    }
    path.push(point);
  };
  for (const point of plan.path.slice(1)) add(point);
  if (path.length === 1) add(world.start.slice());
  if (norm(path.at(-1),goal) > 1e-6 || !Number.isFinite(minimum)) return null;
  return {minimum_m:minimum, bottleneck, length_m:plan.length, path_m:path};
}

export function inspectEnvelope(world, goal, baselinePlan, margin, extraRadius_mm, carBudget) {
  const threshold = margin + extraRadius_mm/1000;
  const nominal = measureStaticPlan(world,goal,baselinePlan);
  const out = {status:'unverified',nominal,alternative:null,proof:null,expanded:0};
  if (nominal && nominal.minimum_m >= threshold - EPS) return {...out,status:'original'};
  const endpoint = endpointLimit(world,goal,threshold);
  if (endpoint) return {...out,status:'blocked',proof:{kind:'endpoint',...endpoint}};
  const barrier = barrierProof(world,goal,threshold);
  if (barrier) return {...out,status:'blocked',proof:barrier};
  const options = {margin:threshold,dynamic:false};
  const plan = world.device==='car'
    ? planVehicle(world,world.start,goal,{...options,heading:0,maxExpanded:carBudget})
    : planPath(world,world.start,goal,options);
  const alternative=measureStaticPlan(world,goal,plan);
  out.expanded=plan.expanded ?? 0;
  if (alternative && alternative.minimum_m >= threshold - EPS) {
    out.status='alternative'; out.alternative=alternative;
  }
  return out;
}
