/** Worker lifecycle with a single terminal transition per recorded run. */
export function createJobQueue({ db, Worker, workerURL, now, maxWorkers = 2 }) {
  const active = new Map(),
    queue = [];
  let suspended = 0;
  function pump() {
    if (suspended) return;
    while (active.size < maxWorkers && queue.length) {
      const pending = queue.shift();
      const started = db
        .prepare(
          "UPDATE runs SET status='running' WHERE id=? AND status='queued'",
        )
        .run(pending.id);
      if (!started.changes) continue;
      const job = { ...pending, settled: false, worker: null };
      active.set(job.id, job);
      const current = () => !job.settled && active.get(job.id) === job;
      const finish = (status, result, error) => {
        if (!current()) return;
        job.settled = true;
        db.prepare(
          "UPDATE runs SET status=?,progress=?,result=?,error=?,finishedAt=? WHERE id=? AND status='running'",
        ).run(
          status,
          status === "completed" ? 1 : 0,
          result ? JSON.stringify(result) : null,
          error || null,
          now(),
          job.id,
        );
        active.delete(job.id);
        job.worker?.terminate().catch(() => {});
        pump();
      };
      try {
        job.worker = new Worker(workerURL, {
          workerData: { config: job.config },
        });
        job.worker.on("message", (message) => {
          if (!current()) return;
          if (message.type === "progress")
            db.prepare(
              "UPDATE runs SET progress=? WHERE id=? AND status='running'",
            ).run(message.progress, job.id);
          if (message.type === "result")
            finish("completed", message.result, null);
          if (message.type === "error") finish("failed", null, message.error);
        });
        job.worker.on("error", (error) =>
          finish("failed", null, error.message),
        );
        job.worker.on("exit", (code) =>
          finish("failed", null, "仿真进程异常退出 " + code),
        );
      } catch (error) {
        finish("failed", null, error.message);
      }
    }
  }
  function enqueue(id, config) {
    if (active.has(id) || queue.some((job) => job.id === id)) return;
    queue.push({ id, config });
    pump();
  }
  async function cancel(id) {
    // Commit the user's cancellation before waiting for asynchronous worker exit.
    const changed = db
      .prepare(
        "UPDATE runs SET status='cancelled',finishedAt=? WHERE id=? AND status IN ('queued','running')",
      )
      .run(now(), id).changes;
    const at = queue.findIndex((job) => job.id === id);
    if (at >= 0) queue.splice(at, 1);
    const job = active.get(id);
    if (job) {
      job.settled = true;
      active.delete(id);
      await job.worker?.terminate().catch(() => {});
    }
    pump();
    return {
      cancelled: !!changed,
      status:
        db.prepare("SELECT status FROM runs WHERE id=?").get(id)?.status ||
        "missing",
    };
  }
  async function cancelMany(ids) {
    suspended++;
    try {
      return await Promise.all(ids.map(cancel));
    } finally {
      suspended--;
      pump();
    }
  }
  return {
    enqueue,
    cancel,
    cancelMany,
    jobStatus: () => ({
      active: active.size,
      queued: queue.length,
      maxWorkers,
    }),
  };
}
