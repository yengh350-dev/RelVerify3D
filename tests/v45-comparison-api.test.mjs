import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { compareRuns } from "../dist/experiment-analysis.js";
import { comparisonLimit, comparisonOrderings, orderingLabel } from "../dist/strategy-comparison.js";

test("batch choices follow the requested order, vehicle controller and work dependencies", () => {
  const goals = [{id:"T1"}, {id:"T2", after:["T1"]}];
  assert.deepEqual(comparisonOrderings({device:"robot",domain:"warehouse",ordering:"listed"},goals), ["listed","euclidean","exact","optimal"]);
  assert.deepEqual(comparisonOrderings({device:"car",ordering:"listed"},goals), ["listed","euclidean"]);
  assert.deepEqual(comparisonOrderings({device:"car",ordering:"exact"},goals), ["exact","listed"]);
  assert.equal(orderingLabel("exact","car"), orderingLabel("euclidean","car"));
  assert.deepEqual(comparisonOrderings({device:"arm",ordering:"exact"},goals), []);
  const reversed = goals.toReversed();
  assert.deepEqual(comparisonOrderings({device:"car",ordering:"exact"},reversed), []);
  assert.deepEqual(comparisonOrderings({device:"robot",ordering:"listed"},reversed), []);
  assert.deepEqual(comparisonOrderings({device:"robot",ordering:"exact"},reversed), ["euclidean","exact","optimal"]);
});

test("compact comparison and full export agree on a real two-strategy warehouse run", { timeout: 90000 }, async () => {
  const base = "http://127.0.0.1:4486";
  const storage = await mkdtemp(join(tmpdir(), "rv-comparison-"));
  const child = fork("server/index.mjs", [], {
    env: { ...process.env, PORT: "4486", RV_STORAGE: storage, RV_TEST_MODE: "1", RV_ORIGIN: base },
    execArgv: [], stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const exited = once(child, "exit");
  async function call(path, body, expected = 200) {
    const response = await fetch(base + "/api/v1" + path, body ? {
      method: "POST", headers: { "X-RV-Client": "web", "Content-Type": "application/json", Origin: base },
      body: JSON.stringify(body),
    } : {});
    const json = await response.json();
    assert.equal(response.status, expected, JSON.stringify(json.error));
    return json.data;
  }
  try {
    await Promise.race([once(child, "message", { signal: AbortSignal.timeout(30000) }), exited.then(() => {throw Error("Service exited before ready")})]);
    const project = await call("/projects", { name: "Comparison test", domain: "warehouse" }, 201);
    const config = { domain: "warehouse", device: "robot", layout: "industrial-v1", operationProfile: "maintenance",
      speed: 1, margin: 0.12, dynamic: false, ordering: "optimal" };
    const batch = await call(`/projects/${project.id}/runs/batch`, { name: "Maintenance", config, orderings: ["exact", "optimal"] }, 202);
    async function waitForSummary(id) {
      const path = "/runs/" + id + "?view=comparison";
      const deadline = Date.now() + 35000;
      let run = await call(path);
      while (["queued", "running"].includes(run.status)) {
        assert.ok(Date.now() < deadline, "Worker did not finish");
        await delay(350);
        run = await call(path);
      }
      assert.equal(run.status, "completed", run.error);
      for (const key of ["trajectory", "telemetry", "events"]) assert.equal(key in run.result, false);
      return run;
    }
    const summaries = await Promise.all(batch.runIds.map(waitForSummary));
    const full = await Promise.all(batch.runIds.map((id) => call("/runs/" + id)));
    for (const run of full) assert.ok(run.result.trajectory.length > 1);
    const analysis = compareRuns(summaries);
    assert.equal(analysis.ranked, true, analysis.summary + analysis.reasons);
    assert.deepEqual(analysis, compareRuns(full));
    const bytes = (records) => Buffer.byteLength(JSON.stringify(records));
    assert.ok(bytes(summaries) < bytes(full));
    console.log(JSON.stringify({ fixture: "warehouse-maintenance-exact-optimal", fullDataBytes: bytes(full), comparisonDataBytes: bytes(summaries) }));
    const barnConfig = {domain:"barn", device:"robot", ordering:"listed", speed:1, margin:0.02, mapId:0, dynamic:false};
    const barnOrders = comparisonOrderings(barnConfig, [{id:"T1"}]);
    assert.equal(barnOrders.length, comparisonLimit);
    const barn = await call(`/projects/${project.id}/runs/batch`, {
      name: "BARN model trace", config: barnConfig, orderings: barnOrders,
    }, 202);
    const barnSummaries = await Promise.all(barn.runIds.map(waitForSummary));
    const barnFull = await Promise.all(barn.runIds.map(id => call("/runs/" + id)));
    assert.deepEqual(barnSummaries.map(r => r.config.ordering), barnOrders);
    assert.match(barnSummaries[barnOrders.indexOf("learned")].result.costModelHash, /^[a-f0-9]{64}$/);
    assert.equal(barnSummaries[0].result.costModelHash, null);
    assert.equal(compareRuns(barnSummaries).ranked, true);
    assert.deepEqual(compareRuns(barnSummaries), compareRuns(barnFull));
    const carConfig = {domain:"campus",device:"car",ordering:"exact",goals:[{id:"T1",name:"Gate",pos:[-27,.8,-24],service_s:.5}]};
    const batchPath = "/projects/"+project.id+"/runs/batch";
    await call(batchPath,{config:carConfig,orderings:["exact","euclidean"]},422);
    await call(batchPath,{config:carConfig,orderings:["exact","optimal"]},422);
    const carOrders = comparisonOrderings(carConfig,carConfig.goals);
    const car = await call(batchPath,{config:carConfig,orderings:carOrders},202);
    const carSummaries = await Promise.all(car.runIds.map(waitForSummary));
    assert.deepEqual(carSummaries.map(r=>r.config.ordering),carOrders);
    for(const run of carSummaries) {
      assert.equal(run.result.metrics.status,"completed");
      assert.ok(Math.abs(run.result.metrics.handovers[0].served_s-.5)<1e-6);
    }
    await call("/runs/" + batch.runIds[0] + "?view=other", null, 422);
  } finally {
    child.kill("SIGTERM");
    await exited;
    await rm(storage, {recursive: true, force: true});
  }
});
