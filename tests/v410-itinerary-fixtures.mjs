import {DEVICES,makeWorld} from '../dist/mission-engine.js';

export function edgeTransfer(seed=0) {
  const world=makeWorld('campus','car');
  const distance=2.15 + ((17*seed)%49)/50;
  const offset=.38+((11*seed)%27)/100;
  const margin=.08+((3*seed)%15)/100,slack=.009+((7*seed)%21)/1000;
  const x=seed%2?-distance:distance, sign=seed%3?-1:1;
  Object.assign(world,{size:[2*(distance+DEVICES.car.radius+margin+slack),16],start:[0,.8,0],obstacles:[],
    goals:[sign*offset,-sign*offset,sign*offset].map((z,i)=>({id:'T'+(i+1),name:'靠边交接 '+(i+1),pos:[x,.8,z],after:i?['T'+i]:[]}))});
  world.dynamic.enabled=false;
  return {world,margin};
}

export function simulate(engine,world,options) {
  const m=new engine.Mission(world,options);m.start();
  let previous=0,zeroSince=true,uninterruptedSignChanges=0;
  while(m.status==='running'){
    const before=m.pos.slice();m.tick(.05);
    const sign=Math.sign(m.linearVelocity??0);
    if (Math.hypot(...m.pos.map((x,i)=>x-before[i]))>1e-9 && sign) {
      if (previous && sign!==previous && !zeroSince) uninterruptedSignChanges++;
      previous=sign;zeroSince=false;
    } else if(m.speed===0) zeroSince=true;
  }
  return {status:m.status,completed:m.completed,distance_m:m.distance,minimum_m:m.minClearance,collisions:m.collisions,
    gearStops:m.log.filter(e=>e.kind==='gear_stop').length,uninterruptedSignChanges,
    largestArrivalError_m:m.stationObservations.reduce((v,o)=>Math.max(v,Math.hypot(...o.position_m.map((x,i)=>x-world.goals.find(g=>g.id===o.goalId).pos[i]))),0)};
}

// Independent closed-form signed circular integration and a point-to-wall oracle
// in the analytic empty-floor fixtures. Sample spacing is at most 1 mm.
export function replayCarControls(world,legs,margin) {
  let [x,y,z]=world.start,heading=0,samples=0,maxPosError=0,maxHeadingError=0,minimum=Infinity;
  for(const leg of legs) {
    if(leg.status!=='verified')break;
    const startError=Math.hypot(x-leg.from_m[0],z-leg.from_m[2]);maxPosError=Math.max(maxPosError,startError);
    for(const c of leg.controls) {
      const ds=c.sign*c.distance,k=Math.tan(c.steer)/DEVICES.car.wheelbase,n=Math.max(1,Math.ceil(Math.abs(ds)/.001));
      let endX=x,endZ=z;
      for(let j=1;j<=n;j++){
        const s=ds*j/n,turn=heading+s*k;
        endX=x+(Math.abs(k)<1e-12?s*Math.cos(heading):(Math.sin(turn)-Math.sin(heading))/k);
        endZ=z+(Math.abs(k)<1e-12?s*Math.sin(heading):(Math.cos(heading)-Math.cos(turn))/k);
        const gap=Math.min(world.size[0]/2-Math.abs(endX),world.size[1]/2-Math.abs(endZ))-DEVICES.car.radius;
        minimum=Math.min(minimum,gap);
        if (gap<margin-1e-8 || gap+1e-8<leg.minimumClearance_m) throw Error('Unsound clearance bound');
        samples++;
      }
      x=endX;z=endZ;heading+=ds*k;
    }
    const delta=heading-leg.endHeading_rad;
    maxHeadingError=Math.max(maxHeadingError,Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))));
    maxPosError=Math.max(maxPosError,Math.hypot(x-leg.to_m[0],y-leg.to_m[1],z-leg.to_m[2]));
  }
  return {maxPosError,maxHeadingError,minimum,samples};
}
