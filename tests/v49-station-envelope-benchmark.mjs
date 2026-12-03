// Re-assess frozen positions to isolate the decision rule from controller changes.
// node tests/v49-station-envelope-benchmark.mjs > reports/v4.9-station-envelope.json
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {assessStations} from "../dist/station-accuracy.js";

const source = new URL("../reports/v4.8-catalog-accuracy.json",import.meta.url);
const bytes = await readFile(source);
const tasks = JSON.parse(bytes).tasks.filter(t=>["robot","drone"].includes(t.device));
const criteria = [];
for (const mode of ["catalog","10mm","5mm"]) {
  for (const bound of [0,1,2,5]) {
    const totals = {mode,tolerance_mm:5,uncertainty_mm:bound,runs:0,within:0,outside:0,indeterminate:0,missing:0};
    for(const task of tasks.filter(t=>t.mode===mode)) {
      const result = {
        config:{device:task.device},
        world:{goals:task.stations.map(r=>({id:r.id,pos:r.target_m}))},
        stationObservations:task.stations.filter(r=>r.position_m!==null)
          .map(r=>({goalId:r.id,time_s:r.time_s,position_m:r.position_m,phase:"station-arrival"})),
      };
      const audit = assessStations(result,5,bound);
      totals.runs++;
      for (const [i,row] of audit.rows.entries()) {
        const saved = task.stations[i];
        assert.equal(row.error_mm,saved.error_mm);
        // Independent scalar oracle using distance to the tolerance limit.
        const allowance = 5 - saved.error_mm;
        const expected = saved.error_mm===null ? "missing" : allowance>=bound ? "within" : allowance < -bound ? "outside" : "indeterminate";
        assert.equal(row.status,expected);
        totals[row.status]++;
      }
    }
    criteria.push(totals);
  }
}
console.log(JSON.stringify({
  source:"reports/v4.8-catalog-accuracy.json",sourceSha256:createHash("sha256").update(bytes).digest("hex"),
  method:"Offline re-interpretation of frozen simulated arrival coordinates under a user-specified deterministic radial bound on relative position. The tested limits are assumptions.",criteria,
},null,2));
