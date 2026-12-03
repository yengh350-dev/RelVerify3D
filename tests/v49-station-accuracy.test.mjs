import assert from "node:assert/strict";
import test from "node:test";
import {assessStations} from "../dist/station-accuracy.js";

function recorded(points) {
  return {
    world:{goals:points.map((_,i)=>({id:"T"+i,pos:[0,0,0]}))},
    stationObservations:points.flatMap((p,i)=>p ? [{goalId:"T"+i,phase:"station-arrival",time_s:i,position_m:p.map(n=>n/1000)}] : []),
  };
}

test("radial acceptance is inclusive at the upper endpoint and strictly outside at the lower endpoint",()=>{
  const run = recorded([[3,4,0],[6,0,0],[7,0,0],[8,0,0],[0,0,0],null]);
  const a = assessStations(run,6,1);
  assert.deepEqual(a.rows.map(r=>[r.lower_mm,r.upper_mm,r.status]),[
    [4,6,"within"],[5,7,"indeterminate"],[6,8,"indeterminate"],[7,9,"outside"],[0,1,"within"],[null,null,"missing"],
  ]);
  assert.deepEqual([a.status,a.withinCount,a.outsideCount,a.indeterminateCount,a.missingCount],["outside",2,1,2,1]);
  assert.equal(assessStations(recorded([[5,0,0],null]),5,1).status,"partial");
  assert.equal(assessStations(recorded([[5,0,0]]),5,1).status,"indeterminate");
  assert.equal(assessStations(recorded([[0,0,0]]),.5,1).status,"indeterminate");
});

test("the zero-bound interpretation preserves the nominal result and does not create historical evidence",()=>{
  const record = recorded([[3,4,0],null]);
  const original = structuredClone(record);
  const a=assessStations(record,5);
  assert.deepEqual(a,assessStations(record,5,0));
  assert.equal(a.schema,"relverify3d.station-accuracy.v1");
  assert.equal(a.rows[0].status,"within");
  assert.equal(assessStations(record,4.9999,0).rows[0].status,"outside");
  assert.equal(assessStations({world:record.world},5,1).status,"unavailable");
  for(const u of [NaN,-1,Infinity,null,"2"])assert.throws(()=>assessStations(record,5,u),RangeError);
  assert.deepEqual(record,original);
});

test("bounds enclose independent 3D perturbations and both extremes are attainable",()=>{
  const points=Array.from({length:17},(_,i)=>[i-8,2*i-5,(7*i)%13]);
  const run=recorded(points);
  for (const u of [0,.25,2,7,24]) {
    const audit=assessStations(run,12,u);
    points.forEach((p,i)=>{
      const d=Math.hypot(...p),row=audit.rows[i];
      // The attainable endpoints are constructed in 3D, independently of the distance rule.
      const direction=p.map(v=>v/d);
      const lower=Math.hypot(...p.map((v,k)=>v-Math.min(d,u)*direction[k]));
      const upper=Math.hypot(...p.map((v,k)=>v+u*direction[k]));
      assert.ok(Math.abs(row.lower_mm-lower)<1e-10 && Math.abs(row.upper_mm-upper)<1e-10);
      for(let j=0;j<25;j++){
        const angle=j*2.39996323,z=(j+.5)/25*2-1,r=Math.sqrt(1-z*z);
        const offset=[Math.cos(angle)*r,Math.sin(angle)*r,z];
        const distance=Math.hypot(...p.map((n,k)=>n+u*offset[k]));
        assert.ok(distance>=row.lower_mm-1e-10 && distance<=row.upper_mm+1e-10);
        if(row.status==="within")assert.ok(distance<=12+1e-10);
        if(row.status==="outside")assert.ok(distance>12-1e-10);
      }
    });
  }
});

test("rounding and incomplete or invalid samples cannot produce a boundary pass",()=>{
  const run=recorded([[5.0004,0,0],null]);
  assert.equal(assessStations(run,5.001,.001).rows[0].status,"indeterminate");
  const huge=recorded([[0,0,0]]);huge.stationObservations[0].position_m[0]=Number.MAX_VALUE;
  assert.equal(assessStations(huge,5,.1).status,"partial");
  const arm=recorded([[3,4,0]]);arm.config={device:"arm"};
  assert.equal(assessStations(arm,5,1).missingCount,1);
  arm.stationObservations[0].phase="tool-hold";
  assert.equal(assessStations(arm,5,1).status,"indeterminate");
});
