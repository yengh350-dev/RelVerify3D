import test from 'node:test';
import assert from 'node:assert/strict';
import { Mission, planPath, sweptClearance } from '../dist/mission-engine.js';
import { aisleFixture,routeGap } from './v49-route-fixtures.mjs';

const solve=({w,margin},options={})=>planPath(w,w.start,w.goals[0].pos,{dynamic:false,margin,...options});
test('the published double-offset failure has a feasible certified route and can execute to the dock',()=>{
  const fixture=aisleFixture(0,{reported:true}),{w,margin,radius}=fixture,p=solve(fixture);
  assert.equal(p.search.method,'opening-graph');assert.ok(p.search.visibilityNodes<=66);
  assert.ok(p.search.visibilityChecks<=p.search.visibilityNodes*(p.search.visibilityNodes-1)/2);
  assert.deepEqual(p.path[0],w.start);assert.deepEqual(p.path.at(-1),w.goals[0].pos);
  assert.ok(routeGap(w,p.path,radius)>=margin-1e-9);
  assert.deepEqual(solve(fixture).path,p.path);
  const run=new Mission(w,{margin,arrivalTolerance_m:.005});
  run.start();for(let i=0;i<7202 && run.status==='running';i++)run.tick(.05);
  assert.equal(run.status,'completed');assert.equal(run.stationObservations.length,1);
  assert.ok(run.minClearance>=margin-1e-9);assert.equal(run.collisions,0);
});
test('held-out two-to-five-gate passages are independently certified in both travel and axis directions',()=>{
  for(let seed=0;seed<32;seed++){
    const open=aisleFixture(seed),closed=aisleFixture(seed,{closed:true});
    assert.ok(routeGap(open.w,open.witness,open.radius)>=open.margin-1e-9);
    const planned=solve(open);
    assert.ok(planned.ok,'seed '+seed);
    assert.ok(routeGap(open.w,planned.path,open.radius)>=open.margin-1e-9);
    assert.equal(solve(closed).ok,false,'sealed seed '+seed);
  }
});
test('active actor occupying the mouth obstructs a geometric connector at the specified planning instant',()=>{
  const fixture=aisleFixture(0,{reported:true});
  fixture.w.dynamic={enabled:true,radius:.55,height:1.8,route:{center:[-1.5,-1],span:0,maxSpeed:0}};
  assert.equal(solve(fixture).ok,true);
  assert.equal(solve(fixture,{dynamic:true,time:2}).ok,false);
});

test('the controller brakes at a tight throat before switching to the next bearing',()=>{
  for(const [seed,bays] of [[126,3],[144,5]]){
    const {w,margin}=aisleFixture(seed,{bays});const run=new Mission(w,{margin,arrivalTolerance_m:.005});
    run.start();
    for(let i=0;i<7202 && run.status==='running';i++)run.tick(.05);
    assert.equal(run.stationObservations.length,1);assert.equal(run.status,'completed');
    assert.equal(run.collisions,0);assert.ok(run.minClearance>=margin-1e-9);
  }
});

test('indexed bottleneck witness identifies co-named facilities and clears its index at a boundary or actor',()=>{
  const {w}=aisleFixture(0,{reported:true});
  w.obstacles=[{id:'障碍',x:4,z:-3,sx:1,sz:1,h:2},{id:'障碍',x:0,z:0,sx:1,sz:1,h:2}];
  const witness={obstacleIndex:null},a=[-2,.35,.8],b=[2,.35,.8];
  const gap=sweptClearance(w,a,b,'robot',0,0,0,witness);
  assert.ok(Math.abs(gap+.04)<1e-9);assert.deepEqual(witness,{kind:'obstacle',id:'障碍',obstacleIndex:1});
  const legacy={};sweptClearance(w,a,b,'robot',0,0,0,legacy);
  assert.deepEqual(legacy,{kind:'obstacle',id:'障碍'});
  sweptClearance(w,[-4.98,.35,4],[-4.98,.35,2],'robot',0,0,0,witness);
  assert.deepEqual(witness,{kind:'boundary',id:'world',obstacleIndex:null});
  w.dynamic={enabled:true,radius:.5,route:{center:[0,.8],span:0,maxSpeed:0}};
  sweptClearance(w,a,b,'robot',0,0,0,witness);
  assert.deepEqual(witness,{kind:'dynamic',id:'dynamic',obstacleIndex:null});
});
