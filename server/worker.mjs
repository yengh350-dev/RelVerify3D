import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Mission, makeWorld } from "../dist/mission-engine.js";
const c = workerData.config;
const engineVersion = createHash("sha256")
  .update(readFileSync(new URL("../dist/mission-engine.js", import.meta.url)))
  .digest("hex");
const maps = JSON.parse(
  readFileSync(new URL("../dist/data/barn-maps.json", import.meta.url)),
).maps;
const model = JSON.parse(
  readFileSync(new URL("../dist/data/cost-model.json", import.meta.url)),
);
try {
  const map = maps.find((m) => m.id === c.mapId) || maps[0];
  const w = makeWorld(c.domain, c.device, c.domain === "barn" ? map : null, c.layout || "legacy");
  if (c.goals) w.goals = c.goals;
  w.dynamic.enabled = c.dynamic && !["workcell", "barn"].includes(c.domain);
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
        gridResolution: w.gridResolution,
        barnId: c.domain === "barn" ? c.mapId : null,
      }),
    )
    .digest("hex");
  const m = new Mission(w, {
    speed: c.speed,
    margin: c.margin,
    ordering: c.ordering,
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
  });
  let ticks = 0,
    trajectory = [frame()];
  while (m.status === "running" && ticks < 7202) {
    m.tick(0.05);
    ticks++;
    if (ticks % 4 === 0) trajectory.push(frame());
    if (ticks % 100 === 0)
      parentPort.postMessage({
        type: "progress",
        progress: Math.min(0.94, m.t / 360),
        completed: m.completed.length,
      });
  }
  if (trajectory.at(-1).t !== +m.t.toFixed(2)) trajectory.push(frame());
  const result = {
    schemaVersion: 4,
    source: "server-worker",
    engine: "deterministic kinematic simulation",
    engineVersion,
    step_s: 0.05,
    config: c,
    world: { size: w.size, height: w.height, layout: w.layout, zones: w.zones || [], start: w.start, goals: w.goals, geometryHash },
    metrics: m.export().result,
    events: m.log,
    telemetry: m.telemetry,
    trajectory,
    limitations: [
      "Procedural or BARN synthetic geometry; not real-world validation.",
      "Arm contact/self-collision and drone aerodynamics are not modelled.",
      "Collision metrics concern planning proxies only.",
    ],
  };
  parentPort.postMessage({ type: "result", result });
} catch (e) {
  parentPort.postMessage({ type: "error", error: e.message });
}
