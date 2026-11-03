import test from "node:test";
import assert from "node:assert/strict";
import { prepareReplay, replayStateAt } from "../dist/replay.js";
const result = {
  world: { start: [0, 0, 0] },
  trajectory: [
    { t: 0, pos: [0, 0, 0], distance: 0, completed: [] },
    { t: 1, pos: [3, 0, 0], distance: 3, completed: [] },
    { t: 2, pos: [3, 0, 4], distance: 7, completed: ["T1"] },
  ],
  metrics: { status: "timeout", distance: 7 },
  events: [
    { t: 1, text: "move" },
    { t: 2, text: "timeout" },
  ],
  telemetry: [],
};
test("replay reports the recorded per-frame distance, progress and events", () => {
  const frames = prepareReplay(result),
    s = replayStateAt(result, frames, 1.2, true);
  assert.equal(s.distance, 3);
  assert.equal(s.status, "running");
  assert.deepEqual(s.completed, []);
  assert.equal(s.log.length, 1);
  assert.equal(replayStateAt(result, frames, 2, true).status, "timeout");
  assert.equal(replayStateAt(result, frames, 0, false).distance, 0);
});
test("legacy replay derives sampled distance and clearly identifies its source", () => {
  const legacy = {
      ...result,
      trajectory: result.trajectory.map(({ distance, ...p }) => p),
    },
    s = replayStateAt(legacy, prepareReplay(legacy), 1.1);
  assert.equal(s.distance, 3);
  assert.equal(s.distanceSource, "sampled");
});
