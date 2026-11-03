import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { createJobQueue } from "../server/job-queue.mjs";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE runs(id TEXT PRIMARY KEY,status TEXT,progress REAL DEFAULT 0,result TEXT,error TEXT,finishedAt TEXT)",
  );
  const workers = [];
  class Worker extends EventEmitter {
    constructor() {
      super();
      workers.push(this);
    }
    terminate() {
      this.termination ||= new Promise((resolve) => {
        this.exit = resolve;
      });
      return this.termination;
    }
  }
  const q = createJobQueue({
    db,
    Worker,
    workerURL: "controlled-worker",
    now: () => "test-time",
    maxWorkers: 1,
  });
  const submit = (id) => {
    db.prepare("INSERT INTO runs(id,status) VALUES(?,'queued')").run(id);
    q.enqueue(id, {});
  };
  const row = (id) => db.prepare("SELECT * FROM runs WHERE id=?").get(id);
  return { db, workers, q, submit, row };
}
test("cancel commits before worker termination and ignores delayed progress/results", async () => {
  const f = fixture();
  try {
    f.submit("one");
    const pending = f.q.cancel("one");
    assert.equal(f.row("one").status, "cancelled");
    f.workers[0].emit("message", { type: "progress", progress: 0.99 });
    f.workers[0].emit("message", {
      type: "result",
      result: { metrics: { status: "completed" } },
    });
    f.workers[0].emit("error", new Error("late error"));
    f.workers[0].exit(0);
    assert.deepEqual(await pending, { cancelled: true, status: "cancelled" });
    assert.equal(f.row("one").result, null);
    assert.equal(f.row("one").progress, 0);
    assert.deepEqual(await f.q.cancel("one"), {
      cancelled: false,
      status: "cancelled",
    });
  } finally {
    f.db.close();
  }
});
test("project cancellation does not start the project's queued jobs", async () => {
  const f = fixture();
  try {
    f.submit("one");
    f.submit("two");
    f.submit("three");
    const pending = f.q.cancelMany(["one", "two", "three"]);
    f.workers[0].exit(0);
    await pending;
    assert.equal(f.workers.length, 1);
    for (const id of ["one", "two", "three"])
      assert.equal(f.row(id).status, "cancelled");
    assert.deepEqual(f.q.jobStatus(), { active: 0, queued: 0, maxWorkers: 1 });
  } finally {
    f.db.close();
  }
});
test("a finished result cannot be rewritten by cancellation or a late worker error", async () => {
  const f = fixture();
  try {
    f.submit("one");
    f.workers[0].emit("message", { type: "result", result: { value: 42 } });
    f.workers[0].emit("error", new Error("late error"));
    assert.deepEqual(await f.q.cancel("one"), {
      cancelled: false,
      status: "completed",
    });
    assert.equal(JSON.parse(f.row("one").result).value, 42);
    f.workers[0].exit(0);
  } finally {
    f.db.close();
  }
});
