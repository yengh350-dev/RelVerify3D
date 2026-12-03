import { MISSION_TASKS } from '../dist/mission-catalog.js';
import { configuredWorld } from '../dist/scenario-config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mission, clearance, dynamicAt, inspectActorRoute, makeWorld, norm, planPath, segmentSafe, sweptClearance } from '../dist/mission-engine.js';
import { inspectScene } from '../dist/scene-preflight.js';

function room(device='robot') {
  const w=makeWorld('warehouse',device);
  Object.assign(w,{size:[10,10],height:6,gridResolution:1,obstacles:[], start:[-3,device==='drone'?2:.35,-1.25]});
  w.dynamic.enabled=false;
  w.goals=[{id:'G',name:'交接位',pos:[3,w.start[1],1.75]}];
  return w;
}
function installDoor(w,width) {
  const south=.25-width/2,north=.25+width/2;
  w.obstacles=[
    {id:'south',x:0,z:(south-5)/2,sx:1.4,sz:south+5,h:5},
    {id:'north',x:0,z:(north+5)/2,sx:1.4,sz:5-north,h:5},
  ];
}
function verifyRoute(w,plan,margin) {
  assert.equal(plan.ok,true,plan.error);
  assert.deepEqual(plan.path[0],w.start);
  assert.deepEqual(plan.path.at(-1),w.goals[0].pos);
  let minimum=Infinity, length=0;
  for(let i=1;i<plan.path.length;i++){
    const a=plan.path[i-1],b=plan.path[i];
    assert.ok(segmentSafe(w,a,b,w.device,0,margin,false));
    minimum=Math.min(minimum,sweptClearance(w,a,b,w.device));
    length+=norm(a,b);
  }
  assert.ok(minimum>=margin-1e-10);
  assert.ok(Math.abs(length-plan.length)<1e-10);
  assert.ok(plan.expanded<=85000);
  return minimum;
}
test('a safe loading-door centre falls between primary grid rows; refinement honours the original margin',()=>{
  const w=room();installDoor(w,1);
  const p=planPath(w,w.start,w.goals[0].pos);
  assert.ok(Math.abs(verifyRoute(w,p,.12)-.16)<1e-10);
  assert.equal(p.search.method,'refined-grid');assert.equal(p.search.resolution_m,.5);
  assert.equal(p.search.attempts,2);
  assert.deepEqual(inspectScene(w).tasks[0].routeSearch,p.search);
  assert.deepEqual(planPath(w,w.start,w.goals[0].pos).path,p.path);
  installDoor(w,.88);
  assert.equal(planPath(w,w.start,w.goals[0].pos).ok,false);
});
test('bounded drone refinement explores usable ceiling height and refuses a physically closed gap',()=>{
  const w=room('drone');
  w.obstacles=[{id:'bridge',x:0,z:0,sx:.4,sz:10,h:4.08}];
  const p=planPath(w,w.start,w.goals[0].pos);
  assert.equal(p.search.method,'refined-grid');
  assert.ok(Math.abs(verifyRoute(w,p,.12)-.12)<1e-10);
  assert.ok(p.path.some(v=>v[1]>5));
  w.obstacles[0].h=4.2;
  assert.equal(planPath(w,w.start,w.goals[0].pos).ok,false);
});
test('direct routes and invalid endpoints do not launch the refinement pass',()=>{
  const w=room(), goal=w.goals[0].pos;
  const direct=planPath(w,w.start,goal);
  assert.deepEqual(direct.search,{method:'direct',resolution_m:1,attempts:1,expanded:0});
  w.obstacles=[{id:'covered',x:goal[0],z:goal[2],sx:1,sz:1,h:2}];
  const p=planPath(w,w.start,goal);
  assert.ok(!p.ok);assert.equal(p.expanded,0);assert.equal(p.search.attempts,1);
});
test('swept personnel footprint detects a sliver strictly between the old 201 samples',()=>{
  const w=room(); w.size=[50,12];
  w.dynamic={enabled:true,radius:.08,route:{center:[0,2],span:20,maxSpeed:1.6}};
  w.obstacles=[{id:'pin',x:.31,z:2,sx:.01,sz:.01,h:1}];
  let sampled=Infinity;
  for(let i=0;i<=200;i++){
    const pos=dynamicAt(w,i*2*Math.PI/(200*.08));
    sampled=Math.min(sampled,Math.max(Math.abs(pos[0]-.31)-.005,0)-.08);
  }
  assert.ok(sampled>.2);
  const audit=inspectScene(w);
  assert.equal(audit.checks.find(c=>c.id==='actor-route').status,'fail');
  assert.equal(audit.actorRoute.minClearance_m,-.08);
  assert.deepEqual(audit.actorRoute.limiter,{kind:'obstacle',id:'pin',obstacleIndex:0});
  assert.deepEqual(audit.actorRoute.startXZ,[-20,2]);assert.deepEqual(audit.actorRoute.endXZ,[20,2]);
  w.dynamic.route.maxSpeed=0;
  const stopped=inspectActorRoute(w);
  assert.deepEqual(stopped.startXZ,[0,2]); assert.equal(stopped.maxSpeed_mps,0);
  assert.ok(Math.abs(stopped.minClearance_m-.225)<1e-10);
  w.dynamic.route.center=[24.97,2];assert.equal(inspectActorRoute(w).limiter.id,'X+');
});
test('clearance witness tracks boundary, unlabelled fixtures and moving actors without changing its numeric verdict',()=>{
  const w=room('drone'),hit={};
  const gap=(p, include=true)=>{
    const d=clearance(w,p,w.device,0,include,hit);
    assert.equal(d,clearance(w,p,w.device,0,include));
    return d;
  };
  gap([0,5.2,0]);assert.deepEqual(hit,{kind:'boundary',id:'Y+',obstacleIndex:null});
  w.obstacles=[{x:0,z:0,sx:1,sz:1,h:2}];
  gap([0,1,0]);assert.deepEqual(hit,{kind:'obstacle',id:null,obstacleIndex:0});
  w.dynamic={enabled:true,radius:.3,height:2,route:{center:[2,2],span:1,maxSpeed:1}};
  gap([2,1,2]);assert.deepEqual(hit,{kind:'dynamic',id:'dynamic',obstacleIndex:null});
  gap([2,1,2],false);assert.equal(hit.kind,'boundary');
});
test('a certified throat handles a phase missed by both lattices and rejects a sealed exit',()=>{
  const w=room(), half=.485;
  w.obstacles=[
    {id:'deep-left',x:-.2,z:(-5-half)/2,sx:1.4,sz:5-half,h:3},
    {id:'shallow-right',x:.15,z:(5+half)/2,sx:.6,sz:5-half,h:2},
  ];
  const path=planPath(w,w.start,w.goals[0].pos);
  verifyRoute(w,path,.12);
  assert.equal(path.search.method,'opening-centre');
  assert.equal(path.gridLength,null);assert.ok(path.search.connectorChecks<=32);
  // Directly behind the narrow passage a third wall seals the destination off.
  w.obstacles.push({id:'seal',x:1.75,z:0,sx:.1,sz:10,h:3});
  assert.equal(planPath(w,w.start,w.goals[0].pos).ok,false);
});

test('vehicle preflight isolates current heading and static geometry from a live actor',()=>{
  const w=room('car');
  w.size=[28,24];w.start=[-5,.35,-2];w.goals=[{id:'C',pos:[3,.35,3]}];
  w.dynamic={enabled:true,radius:.4,route:{center:[-5,-2],span:1,maxSpeed:.5}};
  const r=inspectScene(w),t=r.tasks[0];
  assert.ok(r.valid);assert.equal(t.staticReachable,true);assert.ok(t.pathLength_m>=Math.hypot(8,5)-1e-9);
  assert.equal(t.routeSearch.startHeading_rad,0);assert.equal(t.routeSearch.stop,'arrived');
  assert.ok(r.expanded<=8000);assert.ok(w.dynamic.enabled);
});

test('vehicle preflight separates a bounded inconclusive search from a proven invalid goal',()=>{
  const w=room('car');w.size=[100,30];w.start=[-35,.35,0];w.dynamic.enabled=false;
  // A finite enclosure has no full-room sectional proof. Keep the budget test distinct from geometric blockage.
  w.obstacles=[...[18,30].map(x=>({id:'side'+x,x,z:0,sx:.2,sz:14,h:2})),
    ...[-7,7].map(z=>({id:'end'+z,x:24,z,sx:12,sz:.2,h:2}))];
  w.goals=Array.from({length:8},(_,i)=>({id:'T'+i,pos:[20+i,.35,i-4]}));
  const r=inspectScene(w);
  assert.equal(r.valid,true);assert.equal(r.unverifiedGoalCount,8);
  assert.ok(r.expanded<=8000 && r.expanded>0);
  assert.ok(r.tasks.every(t=>t.staticReachable===null && t.pathLength_m===null && t.routeSearch.stop==='budget'));
  assert.equal(r.checks.find(c=>c.id==='goal-T0').status,'info');
  w.goals=[{id:'inside',pos:[18,.35,0]}];
  const blocked=inspectScene(w);
  assert.equal(blocked.valid,false);assert.equal(blocked.tasks[0].staticReachable,false);
  assert.equal(blocked.tasks[0].routeSearch,null);assert.equal(blocked.expanded,0);
});

function runWithArrivalTolerance(task, tolerance) {
  const w=configuredWorld(task.config);
  const mission=new Mission(w,{...task.config,arrivalTolerance_m:tolerance});
  mission.start();
  for(let i=0;i<7202 && mission.status==='running';i++) mission.tick(.05);
  const gaps=mission.stationObservations.map(hit=>norm(hit.position_m,w.goals.find(g=>g.id===hit.goalId).pos));
  return {mission,gaps};
}
for(const id of ['wh-crossdock-merge','wh-crossdock-flight'])test('station tolerance controls actual final navigation for '+id,()=>{
  const task=MISSION_TASKS.find(t=>t.id===id);
  const original=runWithArrivalTolerance(task,undefined), explicit=runWithArrivalTolerance(task,.1);
  assert.deepEqual(explicit.mission.stationObservations,original.mission.stationObservations);
  assert.ok(Math.max(...original.gaps)>.05);
  for(const tolerance of [.005,.01,.025,.05]) {
    const {mission,gaps}=runWithArrivalTolerance(task,tolerance);
    assert.equal(mission.status,'completed');assert.equal(gaps.length,task.config.goals.length);
    assert.ok(gaps.every(gap=>gap<=tolerance));
    assert.equal(mission.collisions,0);
    assert.ok(mission.minClearance>=task.config.margin-1e-6);
  }
});
test('precision acceptance rejects invalid tolerance and never records a truncated path as an arrival',()=>{
  const w=room();
  for(const tolerance of [0,.004,.101,Infinity,NaN])
    assert.throws(()=>new Mission(w,{arrivalTolerance_m:tolerance}),RangeError);
  const mission=new Mission(w,{arrivalTolerance_m:.005});
  mission.start();mission.path=[];mission.tick(.05);
  assert.equal(mission.status,'blocked');assert.equal(mission.stationObservations.length,0);
});
