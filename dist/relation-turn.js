// A fixed-center, directed yaw of a rectangular footprint in one rectangular
// painted region. Coordinates follow Three.js positive rotation about world Y.
const rad = Math.PI / 180;
const boundaries = ['+X','-X','+Z','-Z'];
const payloads = new Set(['pallet','cart','bin','box']);
const vector = (v,n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const measurable = o => o && vector(o.pos,2) && vector(o.size,3) && o.size.every(n=>n>0) && Number.isFinite(o.rotation);

export function turnSources(run) {
  const observed = new Map();
  if (!Number.isInteger(run?.sceneVersion) || !Array.isArray(run.steps)) return [];
  for (const step of run.steps) {
    if (step.sceneVersion !== run.sceneVersion || !Array.isArray(step.observations)) continue;
    for (const o of step.observations) {
      if (!o || typeof o.id !== 'string') continue;
      if (!measurable(o) || o.viewId !== step.viewId || o.step !== step.index) {
        observed.delete(o.id);
        continue;
      }
      if (o.category === 'zone' || payloads.has(o.category))
        observed.set(o.id,{...o,sceneVersion:step.sceneVersion});
    }
  }
  return [...observed.values()];
}

export function auditTurn(target, zone, turn_deg, reserve_mm = 0) {
  if (!measurable(target) || !measurable(zone) || zone.category !== 'zone' || !payloads.has(target.category))
    throw new RangeError('转位校核需要带位置、朝向和外廓尺寸的载物与标线区。');
  if (!Number.isFinite(turn_deg) || Math.abs(turn_deg)>360 || !Number.isFinite(reserve_mm) || reserve_mm<0 || reserve_mm>1000)
    throw new RangeError('转角应在 −360° 至 360° 内，附加边距应在 0 至 1000 mm 内。');
  const [dx,dz]=target.pos.map((x,i)=>x-zone.pos[i]), ca=Math.cos(zone.rotation), sa=Math.sin(zone.rotation);
  const center = [dx*ca-dz*sa,dx*sa+dz*ca];
  const halfX=target.size[0]/2, halfZ=target.size[2]/2, zx=zone.size[0]/2, zz=zone.size[2]/2;
  const reserve=reserve_mm/1000;
  const epsilon=64*Number.EPSILON*Math.max(1,zx,zz,halfX,halfZ,...center.map(Math.abs));
  const initial=Math.atan2(Math.sin(target.rotation-zone.rotation),Math.cos(target.rotation-zone.rotation));
  const end=initial+turn_deg*rad;
  function sample(angle) {
    const c=Math.cos(angle), s=Math.sin(angle);
    const corners=[[-halfX,-halfZ],[halfX,-halfZ],[halfX,halfZ],[-halfX,halfZ]].map(([x,z])=>
      [center[0]+x*c+z*s,center[1]-x*s+z*c]);
    const spreadX=halfX*Math.abs(c)+halfZ*Math.abs(s),spreadZ=halfX*Math.abs(s)+halfZ*Math.abs(c);
    const margins=[zx-center[0]-spreadX,zx+center[0]-spreadX,zz-center[1]-spreadZ,zz+center[1]-spreadZ];
    const min=Math.min(...margins),i=margins.indexOf(min);
    return {turn_deg:(angle-initial)/rad,clearance_m:min,edge:boundaries[i],corners_zoneXZ_m:corners};
  }
  // Each signed edge projection has interior maxima at +/-atan2(b,a)+k*pi.
  // Between consecutive extrema the per-edge maximum is at an endpoint.
  const angles=[initial,end],lo=Math.min(initial,end),hi=Math.max(initial,end);
  for(const peak of [Math.atan2(halfZ,halfX),Math.atan2(halfX,halfZ)]) for(const sign of [-1,1]){
    const phase=sign*peak;
    for(let k=Math.ceil((lo-phase)/Math.PI);phase+k*Math.PI<hi;k++){
      const a=phase+k*Math.PI;
      if(a>lo)angles.push(a);
    }
  }
  const poses=angles.sort((a,b)=>turn_deg>=0?a-b:b-a).map(sample);
  const first=poses[0],last=poses.at(-1),worst=poses.reduce((a,b)=>b.clearance_m<a.clearance_m-epsilon?b:a);
  const firstFail=poses.findIndex(p=>p.clearance_m<reserve-epsilon);
  let limit=null;
  if(firstFail===0)limit=0;
  else if(firstFail>0){
    let a=poses[firstFail-1].turn_deg,b=poses[firstFail].turn_deg;
    for(let i=0;i<50;i++){
      const mid=(a+b)/2;
      if(sample(initial+mid*rad).clearance_m>=reserve)a=mid;else b=mid;
    }
    limit=a;
  }
  return {schema:'relverify3d.turn-envelope.v1',frame:'zone-local-XZ',model:'fixed-center-rectangle-yaw',
    target,zone,turn_deg,reserve_mm,
    status:firstFail===-1?'contained':firstFail===0?'insufficient-at-start':'insufficient-on-turn',
    start:first,end:last,worst,firstLimit_deg:limit,
    assumption:'中心固定、外廓刚性、区域静止；仅校核选定地面区域四条边界。'};
}
