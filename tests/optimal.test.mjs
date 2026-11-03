import test from "node:test";
import assert from "node:assert/strict";
import {
  makeWorld,
  optimalGoalOrder,
  planPath,
  Mission,
} from "../dist/mission-engine.js";
function permutations(a) {
  return a.length
    ? a.flatMap((x, i) =>
        permutations(a.filter((_, j) => j !== i)).map((b) => [x, ...b]),
      )
    : [[]];
}
test("Held–Karp matches exhaustive open-route optimum and keeps all goals", () => {
  const w = makeWorld("warehouse", "robot");
  w.obstacles = [];
  w.dynamic.enabled = false;
  const start = [0, 0.3, 0],
    goals = [
      { id: "A", name: "A", pos: [2, 0.3, 0] },
      { id: "B", name: "B", pos: [-3, 0.3, 0] },
      { id: "C", name: "C", pos: [3, 0.3, 4] },
      { id: "D", name: "D", pos: [-3, 0.3, 4] },
    ];
  const r = optimalGoalOrder(w, start, goals, { margin: 0.12 });
  const costs = permutations(goals).map((seq) => {
    let p = start,
      v = 0;
    for (const g of seq) {
      v += planPath(w, p, g.pos, { margin: 0.12, dynamic: false }).length;
      p = g.pos;
    }
    return v;
  });
  assert.equal(new Set(r.order).size, 4);
  assert.ok(Math.abs(r.cost - Math.min(...costs)) < 1e-7);
});
test("unsupported heading-dependent car and ordered arm return explicit scope", () => {
  for (const device of ["car", "arm"]) {
    const w = makeWorld(device === "car" ? "campus" : "workcell", device);
    assert.equal(optimalGoalOrder(w, w.start, w.goals).unsupported, true);
  }
});
test("unreachable geometry is reported instead of inventing a finite cost", () => {
  const w = makeWorld("warehouse", "robot");
  const g = [{ id: "B", name: "outside", pos: [100, 0.3, 100] }];
  const r = optimalGoalOrder(w, w.start, g);
  assert.equal(r.cost, null);
  assert.equal(r.unreachable, true);
});
test("analytic segment clearance catches a sub-sample corner violation", async () => {
  const { segmentSafe, clearance } = await import("../dist/mission-engine.js");
  const w = makeWorld("warehouse", "robot");
  w.dynamic.enabled = false;
  const a = [1.9826415341326733, 0.35, 5.744782582771852],
    b = [3.4, 0.35, 6];
  assert.ok(clearance(w, a, "robot", 0, false) > 0.12);
  assert.ok(clearance(w, b, "robot", 0, false) > 0.12);
  assert.equal(segmentSafe(w, a, b, "robot", 0, 0.12, false), false);
});
test("warehouse seed 1003 finishes safely instead of repeating the same corner replan", async () => {
  const fs = await import("node:fs");
  const r = JSON.parse(
    fs.readFileSync(
      new URL("../reports/v4-ordering-benchmark.json", import.meta.url),
    ),
  ).records.find((r) => r.seed === 1003);
  const w = makeWorld("warehouse", "robot");
  w.dynamic.enabled = false;
  w.goals = r.goals;
  const m = new Mission(w, { ordering: "optimal", margin: 0.12 });
  m.start();
  for (let i = 0; i < 7202 && m.status === "running"; i++) m.tick(0.05);
  assert.equal(m.status, "completed");
  assert.equal(m.completed.length, 4);
  assert.equal(m.collisions, 0);
  assert.ok(m.minClearance >= 0.12 - 1e-8);
});
