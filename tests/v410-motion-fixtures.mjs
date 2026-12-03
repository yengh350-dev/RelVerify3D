// Synthetic motion and industrial handoff cases. Independent fixture parameters
// change room side, station coordinate, actor speed/span, and required service time.
export function fixture(engine, family, seed=0) {
  const side=seed%2 ? -1 : 1;
  const w=engine.makeWorld('warehouse',family==='precision'?'robot':'drone');
  const y=w.device==='robot'?.35:1.32;
  Object.assign(w,{size:[18,16],height:4,obstacles:[],gridResolution:1,start:[-4,y,-2.3],
    dynamic:{enabled:true,radius:.45,height:2.4,route:{center:[0,0],span:4,maxSpeed:1.5}},
    goals:[{id:'T1',name:'交接位',pos:[0,y,0]}]});
  const g=w.goals[0],route=w.dynamic.route;
  if(family==='precision'){
    w.start=[side*(-2.8-(seed%5)*.21),y,0];route.center=[0,3+(seed%3)*.17];route.span=1.4;
    route.maxSpeed=.8+(seed%4)*.25;
  }else if(family==='handoff'||family==='no-window'){
    const x=2.95+(seed%5)*.09;
    g.pos=[x,y,0];w.start=[x,y,side*(2.1+(seed%4)*.14)];
    route.span=4.2+(seed%3)*.15;route.maxSpeed=.54+(seed%6)*.03;
    w.operations={zones:[],serviceSeconds:{T1:6+(seed%4)*.2}};
    if(family==='no-window'){
      w.start=[...g.pos];route.maxSpeed=4;w.operations.serviceSeconds.T1=20;

    }
  }else if(family==='gate'){
    w.start=[0,y,side*(-3.4-(seed%4)*.12)];g.pos=[0,y,side*3.5];
    const width=2.05+(seed%4)*.05;w.height=3.5;
    for(const sign of [-1,1])w.obstacles.push({id:'guard'+sign,x:sign*(9+width/2)/2,z:0,sx:9-width/2,sz:.35,h:3.5});
    route.span=3.4+(seed%5)*.11;route.maxSpeed=1.1+(seed%5)*.11;
  }else if(family==='unsafe-start'){w.start=[1.6,y,0];}
  else if(family==='parked'){route.maxSpeed=0;}
  else if(family==='sealed'){w.obstacles=[{id:'closed',x:0,z:-1,sx:18,sz:.3,h:4}];}
  else if(family!=='occupied')throw Error('unknown fixture');
  return w;
}

export function execute(engine,world,options={},sample=false){
  const m=new engine.Mission(world,{ordering:'euclidean',arrivalTolerance_m:.005,...options});
  let sampledMin=Infinity,sampledServiceMin=Infinity;
  m.start();
  for(let i=0;i<=7202 && m.status==='running';i++){
    const from=m.pos.slice(),t=m.t,previousService=m.serviceTime_s;
    m.tick(.05);
    if(!sample||!world.dynamic.enabled)continue;
    const route=world.dynamic.route,actor=world.dynamic;
    if(!route) continue;
    for(let j=0;j<=8;j++){
      const u=j/8,at=t+u*(m.t-t);
      const x=from[0]+u*(m.pos[0]-from[0]),z=from[2]+u*(m.pos[2]-from[2]),y=from[1]+u*(m.pos[1]-from[1]);
      const ax=route.center[0]+route.span*Math.sin(at*route.maxSpeed/route.span);
      const dy=world.device==='drone'?Math.max(0,y-actor.height,-y):0;
      const gap=Math.hypot(x-ax,z-route.center[1],dy)-engine.DEVICES[world.device].radius-actor.radius;
      sampledMin=Math.min(gap,sampledMin);
      if(m.serviceTime_s>previousService)sampledServiceMin=Math.min(gap,sampledServiceMin);
    }
  }
  return {status:m.status,completed:m.completed.slice(),simTime_s:m.t,modelMinimum_m:Number.isFinite(m.minClearance)?m.minClearance:null,
    overlaps:m.collisions,requestedClearance_m:m.margin,service_s:m.serviceTime_s,wait_s:m.waitTime_s,dispatchWait_s:m.dispatchWait_s??null,holds:m.log.filter(e=>e.kind==='wait').length,
    finalPosition_m:m.pos,goalError_m:engine.norm(m.pos,world.goals.at(-1).pos),
    sampledActorMin_m:Number.isFinite(sampledMin)?sampledMin:null,sampledServiceActorMin_m:Number.isFinite(sampledServiceMin)?sampledServiceMin:null,
    events:m.log.filter(e=>['wait','service_start','service_complete','error'].includes(e.kind))};
}
