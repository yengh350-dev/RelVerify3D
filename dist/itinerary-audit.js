// Audit a prescribed station sequence against stationary proxy geometry. For a
// reversible car, the terminal yaw and the control prefix are part of the witness.
import { composeVehicleViaStart, planPath, planVehicle } from './mission-engine.js';
import { serviceTimeFor } from './industrial-operations.js';
import { barrierProof, endpointLimit, measureStaticPlan } from './route-envelope.js';

function searchLeg(world, target, heading, margin, budget) {
  const options={heading,margin,maxExpanded:budget,dynamic:false};
  return world.device==='car' ? planVehicle(world, world.start, target, options) :
    planPath(world, world.start, target, options);
}

function certify(world, target, heading, margin, plan) {
  const checked=measureStaticPlan(world,target,plan,heading);
  return checked && checked.minimum_m >= margin-1e-10 ? checked : null;
}

// 'outward' stores a verified path from the initial pose to this leg's start.
// Reverse it exactly, then take a newly certified route from the initial pose.
function viaStart(car,outward,departure) {
  const length=outward.length+departure.length;
  if (car) return composeVehicleViaStart(outward.controls,departure);
  return {ok:true,length,path:[...[...outward.path].reverse(),...departure.path.slice(1)]};
}

function extendOriginWitness(car,outward,plan) {
  if (!outward) return plan;
  const length=outward.length+plan.length;
  return car ? {length,controls:[...outward.controls,...plan.controls]} :
    {length,path:[...outward.path,...plan.path.slice(1)]};
}

export function inspectItinerary(world,{margin=.12,extraRadius_mm=0,maxExpanded}={}) {
  if (!Number.isFinite(margin) || margin<0 || !Number.isFinite(extraRadius_mm) || extraRadius_mm<0 || extraRadius_mm>1000)
    throw new RangeError('工单净距与额外半径须为有效的非负数，额外半径上限为 1000 mm。');
  const car=world.device==='car', supported=['robot','drone','car'].includes(world.device);
  const cap=car?8000:85000;
  const budget=Number.isFinite(maxExpanded)?Math.max(0,Math.min(cap,Math.floor(maxExpanded))):cap;
  const required=margin+extraRadius_mm/1000, origin={...world,dynamic:{...world.dynamic,enabled:false}};
  const report={schema:'relverify3d.itinerary.v1',order:'listed',status:supported?'verified':'unsupported',
    device:world.device,extraRadius_mm,requiredClearance_m:required,goalOrder:world.goals.map(g=>g.id),
    legs:[],completedLegs:0,prefixLength_m:0,totalLength_m:null,minimumClearance_m:null,
    prefixMinimumClearance_m:null,totalRequiredService_s:0,expanded:0,nodeBudget:budget,firstUnfinishedId:null};
  const arrived=new Set();
  let station=origin.start,heading=0,outward=null;
  for(const [i,goal] of world.goals.entries()) {
    const active=report.status==='verified';
    const leg={fromId:i?world.goals[i-1].id:null,toId:goal.id,name:goal.name??goal.id,
      from_m:active?station.slice():null,to_m:goal.pos.slice(),startHeading_rad:active&&car?heading:null,endHeading_rad:null,
      status:'skipped',reason:supported?'prior-leg':'unsupported',path_m:null,length_m:null,
      minimumClearance_m:null,proof:null,method:null,expanded:0};
    leg.requiredService_s=serviceTimeFor(world,goal.id);
    report.totalRequiredService_s+=leg.requiredService_s;
    report.legs.push(leg);
    if (!active) continue;
    const scene={...origin,start:station};
    const unmet=(goal.after??[]).filter(id=>!arrived.has(id));
    const endpoint=unmet.length?null:endpointLimit(scene,goal.pos,required);
    const barrier=unmet.length||endpoint?null:barrierProof(scene,goal.pos,required);
    if (unmet.length || endpoint || barrier) {
      leg.status='blocked';
      leg.reason=unmet.length?'dependency':endpoint?'endpoint':'barrier';
      leg.proof=unmet.length?{kind:'dependency',missingIds:unmet}:endpoint?{kind:'endpoint',...endpoint}:barrier;
    } else {
      const allowance=Math.floor((budget-report.expanded)/(world.goals.length-i));
      const directBudget=outward?Math.floor(allowance*.75):allowance;
      let plan=searchLeg(scene,goal.pos,heading,required,directBudget);
      leg.expanded=plan.expanded??0;
      let checked=certify(scene,goal.pos,heading,required,plan);
      let departure=null;
      if (!checked && outward) {
        departure=searchLeg(origin,goal.pos,0,required,allowance-leg.expanded);
        leg.expanded+=departure.expanded??0;
        if (departure.ok) {
          plan=viaStart(car,outward,departure);
          checked=certify(scene,goal.pos,heading,required,plan);
        }
      }
      report.expanded+=leg.expanded;
      if (checked) {
        leg.status='verified';leg.reason='route';leg.method=departure?'via-start':'direct-search';
        leg.path_m=checked.path_m;leg.length_m=checked.length_m;leg.minimumClearance_m=checked.minimum_m;
        leg.bottleneck=checked.bottleneck;
        if (car) {leg.controls=plan.controls;heading=checked.endHeading_rad;leg.endHeading_rad=heading;}
        // Carry the replayed endpoint, including any solver-scale residual.
        station=checked.path_m.at(-1);outward=departure||extendOriginWitness(car,outward,plan);
        arrived.add(goal.id);report.completedLegs++;report.prefixLength_m+=checked.length_m;
        report.prefixMinimumClearance_m=Math.min(report.prefixMinimumClearance_m??Infinity,checked.minimum_m);
      } else {leg.status='unverified';leg.reason='search';}
    }
    if (leg.status!=='verified') {
      report.status=leg.status;
      report.firstUnfinishedId=goal.id;
    }
  }
  if (report.status==='verified') {
    report.totalLength_m=report.prefixLength_m;report.minimumClearance_m=report.prefixMinimumClearance_m;
  }
  return report;
}
