// Designed cases with independent widths, directions, permitted side and pedestrian rate.
export function aisleFixture(engine, seed, type='bypass') {
  const w=engine.makeWorld('warehouse','robot'), sign=seed%2 ? -1:1, y=.35;
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  const span=5+random()*3, z=random()-.5, stationOffset=.2+random()*.6;
  Object.assign(w,{size:[24,16],height:4,obstacles:[],gridResolution:.5,
    start:[-sign*(span+.3),y,z],goals:[{id:'R',name:'交接位',pos:[sign*(span-stationOffset),y,z],service_s:(seed%4)*.35}],
    dynamic:{enabled:true,radius:.45+random()*.4,height:1.7,route:{center:[0,z],span,maxSpeed:1.2+random()*3.3}}});
  const barrier=side=>({id:'guard-'+side,x:0,z:z+side*1.03,sx:21,sz:.35,h:2});
  if (type==='bypass' && seed%3!==0) w.obstacles.push(barrier(seed%4<2?1:-1));
  if (type==='closed') w.obstacles.push(...[1,-1].map(s=>({...barrier(s),sx:24})));
  if (type==='overlap') w.start=[0,y,z];
  if (type==='gap') w.start=[w.dynamic.radius+engine.DEVICES.robot.radius+.05,y,z];
  if (type==='off') w.dynamic.enabled=false;
  return w;
}

// Reconstruct the authored sinusoid directly, including the default campus track.
// Distances use Euclidean point/circle and point/box geometry, independent of core sweeps.
export function measure(engine,w,options={},dt=.05) {
  const m=new engine.Mission(w,{ordering:'listed',margin:.12,...options});let sampled=Infinity,samples=0;
  const spec=engine.DEVICES.robot,rx=w.dynamic.route,r=w.dynamic.radius,
    span=rx?.span??w.size[0]*.26,rate=rx?rx.maxSpeed/span:.32,cx=rx?.center[0]??0,cz=rx?.center[1]??22;
  let worstAcceleration=0,worstTurn=0,peakSpeed=0;
  const observe=(x,z,t)=>{
    let d=Math.min(w.size[0]/2-Math.abs(x),w.size[1]/2-Math.abs(z))-spec.radius;
    if(w.dynamic.enabled)d=Math.min(d,Math.hypot(x-cx-span*Math.sin(t*rate),z-cz)-spec.radius-r);
    for(const o of w.obstacles)d=Math.min(d,Math.hypot(Math.max(0,Math.abs(x-o.x)-o.sx/2),Math.max(0,Math.abs(z-o.z)-o.sz/2))-spec.radius);
    sampled=Math.min(sampled,d);samples++;
  };
  observe(m.pos[0],m.pos[2],0);m.start();
  while(m.status==='running') {
    const from=m.pos.slice(),t=m.t,wasScheduled=!!m.aisleMotion,h=m.heading,v=m.speed;
    m.tick(dt);
    for(let j=1;j<=8;j++){const u=j/8;observe(from[0]+(m.pos[0]-from[0])*u,from[2]+(m.pos[2]-from[2])*u,t+(m.t-t)*u);}
    if(wasScheduled && m.t>t){
      worstAcceleration=Math.max(worstAcceleration,Math.abs(v-m.speed)/(m.t-t));
      worstTurn=Math.max(worstTurn,Math.abs(Math.atan2(Math.sin(h-m.heading),Math.cos(h-m.heading)))/(m.t-t));peakSpeed=Math.max(peakSpeed,m.speed);
    }
  }
  const result=m.export().result;
  return {status:m.status,completed:m.completed,simTime_s:m.t,distance_m:m.distance,overlaps:m.collisions,
    lowerBound_m:result.minClearance,independentSampleMinimum_m:sampled,independentSamples:samples,
    served_s:m.serviceTime_s,clearanceEpisodes:m.clearanceEpisodes.length,
    scheduledLegs:m.log.filter(e=>e.evidence?.kind==='shared-aisle').length,
    windowChecks:result.aisleWindowChecks??0,peakSpeed_mps:peakSpeed,peakAcceleration_mps2:worstAcceleration,
    peakTurn_radps:worstTurn,terminal:m.log.at(-1)};
}
