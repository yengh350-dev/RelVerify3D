import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { REPLAY_HEADER, replayFrameLine, replaySignature } from "../dist/replay-signature.js";
import { Mission } from "../dist/mission-engine.js";
import { sceneResources } from "./scene-resources.mjs";
import { configuredWorld } from "../dist/scenario-config.js";
import { assessStations } from "../dist/station-accuracy.js";
import { speedLimitAt } from "../dist/industrial-operations.js";
const { config, mode } = workerData;
const engineSources = ["mission-engine.js", "industrial-operations.js", "scenario-config.js"];
const engineHash = createHash("sha256");
for (const file of engineSources) engineHash.update(file).update(readFileSync(new URL("../dist/" + file, import.meta.url)));
const engineVersion = engineHash.digest("hex");
async function simulate(c, rehearsal = false) {
  const { map, model } = await sceneResources.load(c);
  const w = configuredWorld(c, map);
  const geometryHash = createHash("sha256")
    .update(
      JSON.stringify({
        domain: c.domain,
        device: c.device,
        layout: w.layout,
        size: w.size,
        height: w.height,
        start: w.start,
        obstacles: w.obstacles.map(({ x, z, sx, sz, h }) => ({
          x,
          z,
          sx,
          sz,
          h,
        })),
        dynamic: w.dynamic,
        operations: w.operations || null,
        gridResolution: w.gridResolution,
        barnId: c.domain === "barn" ? c.mapId : null,
      }),
    )
    .digest("hex");
  const m = new Mission(w, {
    speed: c.speed,
    margin: c.margin,
    ordering: c.ordering,
    arrivalTolerance_m: c.arrivalTolerance_m,
    model,
  });
  m.start();
  const frame = () => ({
    t: +m.t.toFixed(2),
    pos: m.pos.slice(),
    heading: m.heading,
    speed: m.speed,
    distance: m.distance,
    minClearance: Number.isFinite(m.minClearance) ? m.minClearance : null,
    joints: m.joints?.slice(),
    carrying: m.carrying,
    gripperClosed: m.gripperClosed,
    armPhaseName: m.armPhaseName,
    payloadPosition: m.payloadPosition?.slice(),
    completed: m.completed.slice(),
    targetId: m.target?.id ?? null,
    operationPhase: m.operationPhase,
    serviceRemaining_s: m.serviceRemaining_s,
    serviceTime_s: m.serviceTime_s,
    waitTime_s: m.waitTime_s,
    zoneViolationTime_s: m.zoneViolationTime_s,
    zoneViolationCount: m.zoneViolationCount,
    speedLimit_mps: Number.isFinite(speedLimitAt(w, m.pos)) ? speedLimitAt(w, m.pos) : null,
    safetyStops: m.safetyStops,
    emergencyStops: m.emergencyStops,
    replans: m.replans,
  });
  const hash = createHash('sha256').update(REPLAY_HEADER), trajectory = [];
  let frameCount = 0, lastFrame = null, ticks = 0;
  function sample() {
    lastFrame = frame();
    hash.update(replayFrameLine(lastFrame));
    frameCount++;
    if (!rehearsal) trajectory.push(lastFrame);
  }
  sample();
  while (m.status === "running" && ticks < 7202) {
    m.tick(0.05);
    ticks++;
    if (ticks % 4 === 0) sample();
    if (!rehearsal && ticks % 100 === 0)
      parentPort.postMessage({
        type: "progress",
        progress: Math.min(0.94, m.t / 360),
        completed: m.completed.length,
      });
  }
  if (lastFrame.t !== +m.t.toFixed(2)) sample();
  if (rehearsal) trajectory.push(lastFrame); // Terminal evidence for the stop audit.
  const result = {
    schemaVersion: 6,
    source: "server-worker",
    engine: "deterministic kinematic simulation",
    engineVersion,
    engineSources,
    costModelHash: model ? createHash("sha256").update(JSON.stringify(model), "utf8").digest("hex") : null,
    step_s: 0.05,
    config: c,
    world: { size: w.size, height: w.height, layout: w.layout, obstacles: w.obstacles, gridResolution: w.gridResolution, zones: w.zones || [], operations: w.operations || null, dynamic: w.dynamic, start: w.start, goals: w.goals, geometryHash },
    metrics: m.export().result,
    clearanceEpisodes: m.clearanceEpisodes,
    stationObservations: m.stationObservations,
    events: m.log,
    telemetry: m.telemetry,
    trajectory,
    replaySignature: replaySignature(frameCount,hash.digest('hex')),
    limitations: [
      "Procedural or BARN synthetic geometry; not real-world validation.",
      "Arm contact/self-collision and drone aerodynamics are not modelled.",
      "Collision metrics concern planning proxies only.",
      "Continuous clearance is a conservative swept lower bound; overlap counts include conservative risk, not physical contact measurements.",
      "Final motion interlock is an ideal stop; no real braking, inertia or actuation latency guarantee.",
    ],
  };
  if (c.arrivalTolerance_m !== undefined) {
    const {tolerance_mm,measuredCount,totalCount,max_mm,status} = assessStations(result,c.arrivalTolerance_m*1000);
    result.metrics.stationAccuracy = {tolerance_mm,measuredCount,totalCount,max_mm,status};
  }
  return result;
}
try {
  if (mode === 'pace') {
    const {runPaceStudy} = await import('../dist/pace-study.js');
    const study = await runPaceStudy(config,c => simulate(c,true));
    parentPort.postMessage({type:'result',result:{mode,study}});
  } else {
    parentPort.postMessage({type:'result',result:await simulate(config)});
  }
} catch (e) {
  parentPort.postMessage({ type: "error", error: e.message });
}
